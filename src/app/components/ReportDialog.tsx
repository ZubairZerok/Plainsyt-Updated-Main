import { useEffect, useState } from 'react';
import { Flag, X } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, cn } from './Primitives';
import { dbReportContent, type ReportReason, type ReportTargetType } from '../lib/db';

export interface ReportTarget {
  targetType: ReportTargetType;
  targetId: string;
  targetUrl: string;
  /** Short description shown in the dialog, e.g. the first words of the post. */
  label?: string;
}

const REASONS: { key: ReportReason; title: string; hint: string }[] = [
  { key: 'spam', title: 'স্প্যাম বা বিজ্ঞাপন', hint: 'বারবার একই লেখা, প্রতারণামূলক লিংক, অপ্রাসঙ্গিক বিক্রি' },
  { key: 'misinformation', title: 'ভুল বা বিভ্রান্তিকর তথ্য', hint: 'কৃষি, স্বাস্থ্য বা বিজ্ঞান নিয়ে মিথ্যা দাবি' },
  { key: 'harassment', title: 'হয়রানি বা অপমানজনক', hint: 'ব্যক্তিগত আক্রমণ, হুমকি, ঘৃণাসূচক ভাষা' },
  { key: 'inappropriate', title: 'অনুপযুক্ত কনটেন্ট', hint: 'অশ্লীল, সহিংস বা প্ল্যাটফর্মের জন্য অনুপযুক্ত' },
  { key: 'other', title: 'অন্য কোনো কারণ', hint: 'নিচে সংক্ষেপে লিখুন' },
];

type Listener = (t: ReportTarget) => void;
let listener: Listener | null = null;

/** Open the report dialog from anywhere (cards, comments, menus). */
export function openReport(target: ReportTarget) {
  listener?.(target);
}

/** Mounted once in the app shell. */
export function ReportHost({ signedIn, onRequireAuth }: { signedIn: boolean; onRequireAuth: (retry: () => void) => void }) {
  const [target, setTarget] = useState<ReportTarget | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    listener = (t) => {
      if (!signedIn) {
        onRequireAuth(() => openReport(t));
        return;
      }
      setReason(null);
      setNote('');
      setTarget(t);
    };
    return () => {
      listener = null;
    };
  }, [signedIn, onRequireAuth]);

  if (!target) return null;
  const close = () => !sending && setTarget(null);
  const submit = async () => {
    if (!reason || sending) return;
    if (reason === 'other' && !note.trim()) {
      toast.error('কারণটি সংক্ষেপে লিখুন।');
      return;
    }
    setSending(true);
    const res = await dbReportContent({ ...target, reason, note: note.trim() });
    setSending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setTarget(null);
    toast.success('ধন্যবাদ — রিপোর্টটি মডারেটরদের কাছে পাঠানো হয়েছে।', { duration: 3500 });
  };

  return (
    <Modal open onClose={close} className="max-w-md" labelledBy="report-title" centerOnMobile>
      <div className="overflow-hidden rounded-2xl border border-canvas-border bg-canvas-card shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-canvas-border px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
              <Flag className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 id="report-title" className="font-bangla text-[17px] font-bold text-slate-900 dark:text-white">
                রিপোর্ট করুন
              </h2>
              {target.label && (
                <p className="mt-0.5 line-clamp-2 font-bangla text-[12.5px] text-slate-500 dark:text-slate-400">“{target.label}”</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="বন্ধ করুন"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-canvas-subtle dark:text-slate-300"
          >
            <X className="size-4" />
          </button>
        </div>

        <div role="radiogroup" aria-labelledby="report-q" className="space-y-2 px-5 py-4">
          <p id="report-q" className="mb-1 font-bangla text-[13.5px] font-semibold text-slate-700 dark:text-slate-200">সমস্যাটি কী?</p>
          {REASONS.map((r) => {
            const active = reason === r.key;
            return (
              <label
                key={r.key}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition',
                  active
                    ? 'border-[#03EF62] bg-emerald-50 dark:bg-[#03EF62]/10'
                    : 'border-canvas-border hover:bg-canvas-subtle',
                )}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={r.key}
                  checked={active}
                  onChange={() => setReason(r.key)}
                  className="mt-1 size-4 accent-[#00703a]"
                />
                <span className="min-w-0">
                  <span className="block font-bangla text-[14px] font-bold text-slate-900 dark:text-white">{r.title}</span>
                  <span className="block font-bangla text-[12.5px] text-slate-500 dark:text-slate-400">{r.hint}</span>
                </span>
              </label>
            );
          })}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 1000))}
            rows={3}
            placeholder={reason === 'other' ? 'কারণটি লিখুন (আবশ্যক)…' : 'আরও কিছু জানাতে চাইলে লিখুন (ঐচ্ছিক)…'}
            aria-label="অতিরিক্ত তথ্য"
            className="mt-2 w-full resize-none rounded-xl border border-canvas-border bg-canvas-subtle px-3 py-2 font-bangla text-[14px] text-slate-900 outline-none focus:border-[#03EF62] dark:text-white"
          />
          <p className="text-right font-bangla text-[11.5px] text-slate-500 dark:text-slate-400">{note.length}/১০০০</p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-canvas-border px-5 py-3">
          <button
            type="button"
            onClick={close}
            className="h-10 rounded-xl px-4 font-bangla text-[13.5px] font-semibold text-slate-600 hover:bg-canvas-subtle dark:text-slate-300"
          >
            বাতিল
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!reason || sending}
            className="h-10 rounded-xl bg-rose-600 px-5 font-bangla text-[13.5px] font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
          >
            {sending ? 'পাঠানো হচ্ছে…' : 'রিপোর্ট পাঠান'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
