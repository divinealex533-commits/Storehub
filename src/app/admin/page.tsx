import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate, naira, startOfLagosDay } from '@/lib/format';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const dynamic = 'force-dynamic';

export default async function AdminOverview() {
  const now = new Date();
  const monthAgo = new Date(Date.now() - 30 * 86_400_000);
  const soon = new Date(Date.now() + 5 * 86_400_000);
  const live = { activeUntil: { gt: now }, suspended: false };
  const commission = await prisma.store.aggregate({ _sum: { commissionOwed: true, commissionPaid: true } });
  const [sellers, liveStores, byPlan, pendingSubs, subRevenue30, subRevenueAll, gmv30, ordersToday, customers, domainReqs, expiring, recentSubs] = await Promise.all([
    prisma.store.count(),
    prisma.store.count({ where: live }),
    prisma.store.groupBy({ by: ['plan'], where: live, _count: true }),
    prisma.subscription.count({ where: { status: 'PENDING' } }),
    prisma.subscription.aggregate({ where: { status: 'APPROVED', reviewedAt: { gte: monthAgo } }, _sum: { amount: true } }),
    prisma.subscription.aggregate({ where: { status: 'APPROVED' }, _sum: { amount: true } }),
    prisma.order.aggregate({ where: { createdAt: { gte: monthAgo } }, _sum: { amount: true }, _count: true }),
    prisma.order.count({ where: { createdAt: { gte: startOfLagosDay() } } }),
    prisma.customer.count(),
    prisma.domainRequest.count({ where: { status: { in: ['REQUESTED', 'PURCHASED'] } } }),
    prisma.store.findMany({ where: { activeUntil: { gt: now, lt: soon }, suspended: false }, orderBy: { activeUntil: 'asc' }, take: 10, include: { owner: { select: { name: true, phone: true } } } }),
    prisma.subscription.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, plan: true, amount: true, status: true, createdAt: true, store: { select: { name: true } } } }),
  ]);
  const planCount = (p: (typeof PLAN_ORDER)[number]) => byPlan.find((b) => b.plan === p)?._count ?? 0;

  return (
    <>
      <PageTitle title="Overview">Everything happening on the site.</PageTitle>
      {(pendingSubs > 0 || domainReqs > 0) && (
        <div className="flex flex-wrap gap-3">
          {pendingSubs > 0 && <Link href="/admin/subscriptions" className="btn btn-primary">{pendingSubs} subscription payment{pendingSubs === 1 ? '' : 's'} to approve</Link>}
          {domainReqs > 0 && <Link href="/admin/domains" className="btn btn-ghost">{domainReqs} domain request{domainReqs === 1 ? '' : 's'}</Link>}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Subscription income (30 days)" value={naira(subRevenue30._sum.amount ?? 0)} hint={`${naira(subRevenueAll._sum.amount ?? 0)} all time`} tone="success" />
        <StatCard label="Active stores" value={liveStores} hint={`${sellers} sellers signed up`} />
        <StatCard label="Store sales (30 days)" value={naira(gmv30._sum.amount ?? 0)} hint={`${gmv30._count} items · ${ordersToday} today`} />
        <StatCard label="Commission collected" value={naira(commission._sum.commissionPaid ?? 0)} hint={<Link href="/admin/commissions" className="text-warn">{naira(Math.max(0, commission._sum.commissionOwed ?? 0))} still owed</Link>} tone="success" />
        <StatCard label="Store customers" value={customers.toLocaleString()} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {PLAN_ORDER.map((p) => <StatCard key={p} label={`${PLANS[p].name} stores`} value={planCount(p)} />)}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-3 text-lg font-semibold text-white">Plans ending in 5 days</h2>
          {expiring.length ? (
            <ul className="divide-y divide-line">
              {expiring.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div><div className="text-white">{s.name}</div><div className="text-muted">{s.owner.name} · {s.owner.phone}</div></div>
                  <span className="text-warn">{formatDate(s.activeUntil!)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">None.</p>
          )}
        </section>
        <section className="card p-6">
          <h2 className="mb-3 text-lg font-semibold text-white">Latest subscription payments</h2>
          {recentSubs.length ? (
            <ul className="divide-y divide-line">
              {recentSubs.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div><div className="text-white">{s.store.name}</div><div className="text-muted">{PLANS[s.plan].name} · {formatDate(s.createdAt)}</div></div>
                  <span className={s.status === 'APPROVED' ? 'text-success' : s.status === 'PENDING' ? 'text-warn' : 'text-danger'}>{naira(s.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No payments yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
