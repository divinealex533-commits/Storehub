import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { lagosDay, naira, startOfLagosDay } from '@/lib/format';
import { features } from '@/lib/plans';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const metadata = { title: 'Analytics' };
export const dynamic = 'force-dynamic';

const DAYS = 14;

export default async function AnalyticsPage() {
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.analytics) return <><PageTitle title="Analytics" /><Locked live={f.live} need="Yearly" /></>;

  const from = new Date(startOfLagosDay().getTime() - (DAYS - 1) * 86_400_000);
  const [orders, newCustomers, top, deposits, allTime] = await Promise.all([
    prisma.order.findMany({ where: { storeId: store.id, createdAt: { gte: from } }, select: { amount: true, createdAt: true, customerId: true } }),
    prisma.customer.count({ where: { storeId: store.id, createdAt: { gte: from } } }),
    prisma.order.groupBy({ by: ['listingId'], where: { storeId: store.id, createdAt: { gte: from } }, _sum: { amount: true }, _count: true, orderBy: { _sum: { amount: 'desc' } }, take: 5 }),
    prisma.deposit.aggregate({ where: { storeId: store.id, status: 'APPROVED', reviewedAt: { gte: from } }, _sum: { approvedAmount: true } }),
    prisma.order.aggregate({ where: { storeId: store.id }, _sum: { amount: true } }),
  ]);
  const titles = await prisma.listing.findMany({ where: { id: { in: top.map((t) => t.listingId) } }, select: { id: true, title: true } });

  const days = Array.from({ length: DAYS }, (_, i) => lagosDay(new Date(from.getTime() + i * 86_400_000)));
  const byDay = new Map(days.map((d) => [d, 0]));
  for (const o of orders) byDay.set(lagosDay(o.createdAt), (byDay.get(lagosDay(o.createdAt)) ?? 0) + o.amount);
  const max = Math.max(1, ...byDay.values());
  const revenue = orders.reduce((a, o) => a + o.amount, 0);
  const buyers = new Set(orders.map((o) => o.customerId)).size;

  return (
    <>
      <PageTitle title="Analytics">The last {DAYS} days of your store.</PageTitle>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`Sales (${DAYS} days)`} value={naira(revenue)} hint={`${orders.length} items · ${naira(allTime._sum.amount ?? 0)} all time`} />
        <StatCard label="Buyers" value={buyers} hint={orders.length ? `Avg ${naira(Math.round(revenue / Math.max(1, buyers)))} each` : undefined} />
        <StatCard label="New customers" value={newCustomers} />
        <StatCard label="Wallet top-ups" value={naira(deposits._sum.approvedAmount ?? 0)} />
      </div>
      <section className="card p-6">
        <h2 className="mb-6 text-lg font-semibold text-white">Daily sales</h2>
        <div className="flex h-48 items-end gap-1.5" role="img" aria-label="Daily sales bar chart">
          {days.map((d) => {
            const v = byDay.get(d) ?? 0;
            return (
              <div key={d} className="group relative flex flex-1 flex-col items-center justify-end">
                <span className="pointer-events-none absolute -top-7 hidden whitespace-nowrap rounded-md bg-panel2 px-2 py-1 text-xs text-white group-hover:block">{naira(v)}</span>
                <div className="w-full rounded-t-md bg-accent" style={{ height: `${Math.max(2, (v / max) * 100)}%`, background: store.accentColor }} />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex gap-1.5 text-[10px] text-muted">
          {days.map((d) => <span key={d} className="flex-1 text-center">{d.slice(8)}</span>)}
        </div>
      </section>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Top products</h2>
        {top.length ? (
          <ul className="space-y-3">
            {top.map((t) => (
              <li key={t.listingId} className="flex items-center justify-between gap-3">
                <span className="truncate text-soft">{titles.find((x) => x.id === t.listingId)?.title ?? 'Removed product'}</span>
                <span className="text-sm text-muted">{t._count} sold · <b className="text-white">{naira(t._sum.amount ?? 0)}</b></span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">No sales in this period.</p>
        )}
      </section>
    </>
  );
}
