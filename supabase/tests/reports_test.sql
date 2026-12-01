-- Content-report tests. Run ONLY against a LOCAL/scratch database, never production:
--   psql -v ON_ERROR_STOP=1 -tA -f supabase/tests/reports_test.sql
\set A '11111111-1111-1111-1111-111111111111'
\set B '22222222-2222-2222-2222-222222222222'
\set E '33333333-3333-3333-3333-333333333333'

create temp table if not exists rresults(name text, pass boolean);
grant all on rresults to anon, authenticated;
create or replace function pg_temp.ok(n text, b boolean) returns void language sql as
$$ insert into rresults values (n, coalesce(b, false)) $$;

insert into auth.users(id,email) values (:'A','a@test.dev'),(:'B','b@test.dev'),(:'E','e@test.dev') on conflict do nothing;
insert into public.app_admins(user_id, role) values (:'E','editor') on conflict (user_id) do update set role='editor';
delete from public.reports;

set role anon;
do $$ begin insert into public.reports(target_type,target_id,reason) values ('post','p1','spam');
  perform pg_temp.ok('anon cannot report', false); exception when others then perform pg_temp.ok('anon cannot report', true); end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'A', 'role','authenticated')::text, false);
insert into public.reports(target_type,target_id,target_url,reason,note) values ('post','p1','/post/p1','spam','buy now');
select pg_temp.ok('member can report', (select count(*) = 1 from public.reports));
do $$ begin insert into public.reports(target_type,target_id,reason) values ('post','p1','spam');
  perform pg_temp.ok('same item reported once per member', false); exception when unique_violation then perform pg_temp.ok('same item reported once per member', true); end $$;
insert into public.reports(reporter_id,target_type,target_id,reason) values ('22222222-2222-2222-2222-222222222222','post','p2','spam');
select pg_temp.ok('forged reporter_id is replaced by the real user', (select reporter_id = '11111111-1111-1111-1111-111111111111'::uuid from public.reports where target_id = 'p2'));
with u as (update public.reports set status = 'dismissed' returning 1) select pg_temp.ok('reporter cannot close own report', (select count(*) = 0 from u));
do $$ begin for i in 1..25 loop insert into public.reports(target_type,target_id,reason) values ('comment','spam-' || i,'spam'); end loop;
  perform pg_temp.ok('rate limit: max 20 per hour', false); exception when raise_exception then perform pg_temp.ok('rate limit: max 20 per hour', true); end $$;

select set_config('request.jwt.claims', json_build_object('sub', :'B', 'role','authenticated')::text, false);
select pg_temp.ok('others cannot read my reports', (select count(*) = 0 from public.reports));

select set_config('request.jwt.claims', json_build_object('sub', :'E', 'role','authenticated')::text, false);
select pg_temp.ok('editor sees the queue', (select count(*) >= 1 from public.reports));
update public.reports set status = 'resolved' where target_id = 'p1';
select pg_temp.ok('editor resolves; resolved_at stamped', (select status = 'resolved' and resolved_at is not null from public.reports where target_id = 'p1'));
reset role;

\echo
select case when pass then 'PASS' else 'FAIL' end as result, name from rresults order by pass, name;
select 'TOTAL ' || count(*) || ', FAILED ' || count(*) filter (where not pass) as summary from rresults;
