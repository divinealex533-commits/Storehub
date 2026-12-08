import { ArrowUpRight } from 'lucide-react';

const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** Small strip: "Want to buy virtual numbers?" → the sister numbers website. */
export default function NumbersBanner({ url, className = '' }: { url: string; className?: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`group flex items-center gap-3 rounded-2xl border border-[#22C55E]/40 bg-gradient-to-r from-[#0B2E1D] to-panel px-4 py-3 transition hover:border-[#22C55E]/80 ${className}`}
    >
      <span className="emoji flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#22C55E] to-[#15803D] text-xl" aria-hidden="true">📱</span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold text-white">Want to buy virtual numbers?</span>
        <span className="block truncate text-soft">Get codes for WhatsApp, Telegram, TikTok and more at {host(url)}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#22C55E] px-3 py-2 text-xs font-bold text-[#052E16] transition group-hover:brightness-110">
        Visit <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </a>
  );
}
