'use client';

import { useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import type { AnnouncementView } from '@/lib/announcements';

const TONE: Record<string, string> = {
  info: 'from-[#4F46E5] to-[#7C3AED]',
  success: 'from-[#15803D] to-[#059669]',
  warning: 'from-[#B45309] to-[#DC2626]',
  promo: 'from-[#F97316] to-[#DB2777]',
};
const KEY = 'sh_ann_hidden';

/** The newest pinned announcement as a bar; each one can be closed (remembered on this device). */
export default function AnnouncementBar({ items, moreHref = '/announcements' }: { items: AnnouncementView[]; moreHref?: string }) {
  const [hidden, setHidden] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      setHidden(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    } catch {
      setHidden([]);
    }
  }, []);
  if (hidden === null) return null;
  const a = items.find((x) => x.pinned && !hidden.includes(x.id));
  if (!a) return null;
  const close = () => {
    const next = [...hidden, a.id].slice(-50);
    setHidden(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  };
  return (
    <div role="status" className={`relative bg-gradient-to-r ${TONE[a.tone] ?? TONE.info} text-white`}>
      <div className="container-x flex items-center gap-3 py-2.5 pr-10 text-sm">
        <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <b>{a.title}</b>
          {a.body && <span className="text-white/90"> {a.body.length > 140 ? `${a.body.slice(0, 140)}…` : a.body}</span>}{' '}
          {a.linkUrl ? (
            <a href={a.linkUrl} className="font-semibold underline underline-offset-2">{a.linkText || 'Learn more'} →</a>
          ) : a.body.length > 140 ? (
            <a href={moreHref} className="font-semibold underline underline-offset-2">Read more →</a>
          ) : null}
        </p>
      </div>
      <button type="button" onClick={close} aria-label="Close announcement" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg hover:bg-white/15">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
