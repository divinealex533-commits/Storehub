import Link from 'next/link';
import { naira } from '@/lib/format';
import ListingThumb from './ListingThumb';
import Stars from './Stars';

export type ProductCardProps = {
  href: string;
  id: string;
  title: string;
  platform: string;
  price: number;
  imageAt: Date | null;
  stock: number;
  storeName?: string;
  pro?: boolean;
  accent?: string;
  rating?: { avg: number; count: number };
  /** e.g. "New" or "Hot" */
  tag?: string;
  /** Best-seller position (1, 2, 3…) */
  rank?: number;
  sold?: number;
};

export default function ProductCard(p: ProductCardProps) {
  return (
    <Link href={p.href} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-line2">
      <div className="relative aspect-[16/10] overflow-hidden">
        <ListingThumb id={p.id} imageAt={p.imageAt} platform={p.platform} className="transition group-hover:scale-[1.03]" />
        <span className={`absolute left-2 top-2 rounded-full px-2.5 py-1 text-xs font-semibold ${p.stock ? 'bg-black/70 text-white' : 'bg-[#3A1520] text-danger'}`}>
          {p.stock ? `${p.stock} in stock` : 'Sold out'}
        </span>
        {p.rank && (
          <span className="bg-store absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-accent font-display text-sm font-bold text-white shadow-lg">#{p.rank}</span>
        )}
        {!p.rank && p.tag && (
          <span className="bg-store absolute right-2 top-2 rounded-full bg-accent px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white">{p.tag}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <div className="text-xs font-medium uppercase tracking-wide text-muted">{p.platform}</div>
        <div className="line-clamp-2 font-semibold text-white">{p.title}</div>
        {p.rating && <Stars value={p.rating.avg} count={p.rating.count} />}
        {!!p.sold && <div className="text-xs text-muted">{p.sold.toLocaleString()} sold</div>}
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="font-display text-lg font-bold" style={p.accent ? { color: p.accent } : undefined}>{naira(p.price)}</span>
          {p.storeName && (
            <span className="flex items-center gap-1 truncate text-xs text-muted">
              {p.pro && <span className="badge bg-[#3D2E0A] px-1.5 py-0.5 text-warn">PRO</span>}
              {p.storeName}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
