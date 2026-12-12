import Link from 'next/link';
import { prisma } from '@/lib/db';
import { PLANS } from '@/lib/plans';
import { storeHref } from '@/lib/store';

const MEDALS = ['🥇', '🥈', '🥉'];

/** "Top stores this week": the 5 sellers with the most items sold in the last 7 days. */
export default async function TopSellers() {
  const since = new Date(Date.now() - 7 * 86_400_000);
  const liveStore = { activeUntil: { gt: new Date() }, suspended: false, reportBlocked: false, plan: { not: null }, owner: { banned: false, role: 'USER' as const } };
  const top = await prisma.order.groupBy({
    by: ['storeId'],
    where: { createdAt: { gte: since }, store: liveStore },
    _count: true,
    orderBy: { _count: { storeId: 'desc' } },
    take: 5,
  });
  if (!top.length) return null;
  const ids = top.map((t) => t.storeId);
  const [stores, ratings, buyers] = await Promise.all([
    prisma.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, slug: true, plan: true, bio: true, tagline: true } }),
    prisma.review.groupBy({ by: ['storeId'], where: { storeId: { in: ids }, hidden: false }, _avg: { rating: true }, _count: true }),
    prisma.order.groupBy({ by: ['storeId', 'customerId'], where: { storeId: { in: ids }, createdAt: { gte: since } } }),
  ]);
  const max = top[0]!._count;

  return (
    <section className="container-x py-12" aria-labelledby="top-sellers">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Leaderboard</p>
          <h2 id="top-sellers" className="h-section mt-2">Top stores this week</h2>
          <p className="mt-1 text-soft">The sellers with the most sales in the last 7 days. Updated live.</p>
        </div>
        <Link href="/signup?as=seller" className="text-sm font-semibold text-accent-text">Get your store on this board →</Link>
      </div>
      <ol className="mt-6 space-y-3">
        {top.map((t, i) => {
          const st = stores.find((x) => x.id === t.storeId);
          if (!st) return null;
          const r = ratings.find((x) => x.storeId === t.storeId);
          const nBuyers = buyers.filter((b) => b.storeId === t.storeId).length;
          return (
            <li key={t.storeId}>
              <Link
                href={storeHref(st)}
                className={`card group flex items-center gap-4 p-4 transition hover:-translate-y-0.5 hover:border-line2 ${i === 0 ? 'border-[#F5B301]/50 bg-gradient-to-r from-[#3D2E0A]/60 to-panel' : ''}`}
              >
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-bold ${i < 3 ? 'bg-white/[0.06]' : 'bg-white/[0.04] text-muted'}`} aria-label={`Rank ${i + 1}`}>
                  {i < 3 ? <span className="emoji text-2xl">{MEDALS[i]}</span> : `#${i + 1}`}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-white group-hover:underline">{st.name}</span>
                    {st.plan && <span className={`badge ${st.plan === 'PRO' ? 'bg-[#3D2E0A] text-warn' : 'bg-white/10 text-soft'}`}>{PLANS[st.plan].name}</span>}
                    {r && r._count > 0 && <span className="text-xs text-warn">★ {(r._avg.rating ?? 0).toFixed(1)} <span className="text-muted">({r._count})</span></span>}
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-muted">{st.tagline || st.bio || `${nBuyers} happy buyer${nBuyers === 1 ? '' : 's'} this week`}</span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    <span className="block h-full rounded-full bg-gradient-to-r from-accent to-[#22C55E]" style={{ width: `${Math.max(8, (t._count / max) * 100)}%` }} />
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-xl font-bold text-white">{t._count.toLocaleString()}</span>
                  <span className="block text-xs text-muted">sold</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
