-- 20261201000000_content_reports.sql
-- Members can report posts, comments, articles, reels and profiles; editors/admins review them.
-- Idempotent. Apply after 20261108000000_security_lockdown.sql.

begin;

create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'article', 'reel', 'profile')),
  target_id   text not null check (length(target_id) between 1 and 200),
  target_url  text not null default '/' check (target_url like '/%' and length(target_url) <= 300),
  reason      text not null check (reason in ('spam', 'misinformation', 'harassment', 'inappropriate', 'other')),
  note        text not null default '' check (length(note) <= 1000),
  status      text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  unique (reporter_id, target_type, target_id)
);
create index if not exists idx_reports_open on public.reports (status, created_at desc);

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select, insert on public.reports to authenticated;
grant update (status) on public.reports to authenticated;

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'open');

drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_editor());

drop policy if exists reports_review on public.reports;
create policy reports_review on public.reports for update to authenticated
  using (public.is_editor()) with check (public.is_editor());

-- Server-owned fields + a simple rate limit (20 reports per hour per member).
create or replace function public.reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.reporter_id := auth.uid();
    new.status := 'open';
    new.created_at := now();
    new.resolved_at := null;
    if (select count(*) from public.reports
         where reporter_id = new.reporter_id and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'অনেকগুলো রিপোর্ট পাঠানো হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' using errcode = 'P0001';
    end if;
  else
    new.resolved_at := case when new.status = 'open' then null else now() end;
  end if;
  return new;
end $$;
drop trigger if exists trg_reports_guard on public.reports;
create trigger trg_reports_guard before insert or update on public.reports
  for each row execute function public.reports_guard();

commit;
