import { ArrowUpRight } from 'lucide-react';

const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** "Do you want to boost your social media account?" → the sister boosting website. */
export default function BoostBanner({ url, className = '' }: { url: string; className?: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`group relative flex flex-col gap-4 overflow-hidden rounded-3xl border border-[#F97316]/40 bg-gradient-to-r from-[#3B1405] via-[#2A0F2E] to-[#1B1747] p-5 transition hover:-translate-y-0.5 hover:border-[#F97316]/80 sm:flex-row sm:items-center sm:p-6 ${className}`}
    >
      <div aria-hidden="true" className="hero-blob absolute -right-10 -top-14 h-44 w-44 rounded-full bg-[#DB2777]/30" />
      <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F97316] to-[#DB2777] text-3xl shadow-lg" aria-hidden="true">
        <span className="emoji">🚀</span>
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block text-xs font-bold uppercase tracking-[0.16em] text-[#FDBA74]">Our sister website</span>
        <span className="mt-1 block font-display text-xl font-bold text-white sm:text-2xl">Do you want to boost your social media account?</span>
        <span className="mt-1 block text-sm text-soft">Get real followers, likes, views and comments for Instagram, TikTok, YouTube, Facebook and more, fast and cheap.</span>
      </span>
      <span className="relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F97316] to-[#DB2777] px-5 py-3 text-sm font-bold text-white shadow-lg transition group-hover:brightness-110">
        Visit {host(url)} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </a>
  );
}
