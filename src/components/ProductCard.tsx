import Link from 'next/link';
import { naira } from '@/lib/format';
import ListingThumb from './ListingThumb';
import Stars from './Stars';
import Countdown from './Countdown';
import { levelInfo } from '@/lib/levels';

export type ProductCardProps = {
  href: string;
  id: string;
  title: string;
  platform: string;
  price: number;
  imageAt: Date | null;
  /** Used for the picture when the product has no photo */
  categoryId?: string | null;
  stock: number;
  storeName?: string;
  pro?: boolean;
  /** ✔ Verified seller */
  verified?: boolean;
  /** 🏅 Seller level 1-3 */
  level?: number;
  accent?: string;
  rating?: { avg: number; count: number };
  /** e.g. "New" or "Hot" */
  tag?: string;
  /** Best-seller position (1, 2, 3…) */
  rank?: number;
  sold?: number;
  /** Running flash deal: price is already the deal price; `was` is the normal price */
  deal?: { percent: number; endsAt: Date; was: number } | null;
};

/** Low stock is shown as a bar that empties as stock runs out. */
const LOW = 10;

export default function ProductCard(p: ProductCardProps) {
  const soldOut = p.stock <= 0;
  const low = !soldOut && p.stock <= LOW;
  const hot = (p.sold ?? 0) >= 20;
  return (
    <Link
      href={p.href}
      className={`card group relative flex flex-col overflow-hidden transition duration-200 hover:-translate-y-1 hover:border-line2 hover:shadow-[0_18px_40px_-20px_rgba(0,0,0,0.8)] ${soldOut ? 'opacity-70' : ''}`}
    >
      <div className="relative aspect-[16/10] overflow-hidden">
        <ListingThumb id={p.id} imageAt={p.imageAt} platform={p.platform} categoryId={p.categoryId} className="transition duration-300 group-hover:scale-[1.05]" />
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />
        <span className={`absolute left-2 top-2 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur ${soldOut ? 'bg-[#3A1520]/90 text-danger' : low ? 'bg-[#3D2E0A]/90 text-warn' : 'bg-black/60 text-white'}`}>
          {soldOut ? 'Sold out' : low ? `Only ${p.stock} left` : `${p.stock.toLocaleString()} in stock`}
        </span>
        {p.deal && !soldOut ? (
          <span className="absolute right-2 top-2 rounded-full bg-gradient-to-r from-[#F97316] to-[#DB2777] px-2.5 py-1 text-xs font-bold text-white shadow-lg">🔥 -{p.deal.percent}%</span>
        ) : p.rank ? (
          <span className="bg-store absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-accent font-display text-sm font-bold text-white shadow-lg">#{p.rank}</span>
        ) : p.tag && !soldOut ? (
          <span className="bg-store absolute right-2 top-2 rounded-full bg-accent px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white">{p.tag}</span>
        ) : hot ? (
          <span className="absolute right-2 top-2 rounded-full bg-[#F97316] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white">🔥 Hot</span>
        ) : null}
        {!soldOut && <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">⚡ Instant</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-semibold uppercase tracking-wide text-muted">{p.platform}</span>
          {!!p.sold && <span className="shrink-0 text-xs text-muted">{p.sold.toLocaleString()} sold</span>}
        </div>
        <div className="line-clamp-2 font-semibold leading-snug text-white">{p.title}</div>
        {p.rating && <Stars value={p.rating.avg} count={p.rating.count} />}
        {low && (
          <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div className="h-full rounded-full bg-gradient-to-r from-[#F97316] to-warn" style={{ width: `${Math.max(8, (p.stock / LOW) * 100)}%` }} />
          </div>
        )}
        <div className="mt-auto min-w-0 pt-2">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-xl font-bold text-white" style={p.accent ? { color: p.accent } : undefined}>{naira(p.price)}</span>
            {p.deal && <span className="text-sm text-muted line-through">{naira(p.deal.was)}</span>}
          </span>
          {p.deal && !soldOut && <Countdown to={p.deal.endsAt} prefix="⏱ Ends in" className="mt-0.5 block text-xs font-semibold text-[#FB923C]" />}
          {p.storeName && (
            <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted">
              {p.pro && <span className="badge shrink-0 bg-[#3D2E0A] px-1.5 py-0.5 text-warn">PRO</span>}
              <span className="truncate">{p.storeName}</span>
              {p.verified && <span className="shrink-0 font-bold text-[#22C55E]" title="Verified seller" aria-label="Verified seller">✔</span>}
              {levelInfo(p.level) && <span className="shrink-0" title={`${levelInfo(p.level)!.name} seller`} aria-label={`${levelInfo(p.level)!.name} seller`}>{levelInfo(p.level)!.emoji}</span>}
            </span>
          )}
        </div>
        <span
          aria-hidden="true"
          className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-bold transition ${soldOut ? 'bg-line text-muted' : 'bg-store bg-accent text-white shadow-[0_8px_20px_-10px_rgba(124,58,237,0.9)] group-hover:brightness-110'}`}
        >
          {soldOut ? 'Sold out · View' : '⚡ Buy now'}
        </span>
      </div>
    </Link>
  );
}
