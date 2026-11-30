import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate, lagosDay, naira, startOfLagosDay } from '@/lib/format';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { whatsappLink } from '@/lib/settings';
import BarChart from '@/components/BarChart';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const dynamic = 'force-dynamic';

const DAYS = 30;

export default async function AdminOverview() {
  const now = new Date();
  const from = new Date(startOfLagosDay().getTime() - (DAYS - 1) * 86_400_000);
  const soon = new Date(Date.now() + 5 * 86_400_000);
  const live = { activeUntil: { gt: now }, suspended: false, reportBlocked: false };
  const [
    sellers, liveStores, byPlan, pendingSubs, pendingWithdrawals, domainReqs, blocked,
    subs, orders, newStores, commissionAll, subsAll, held, expiring, latest,
  ] = await Promise.all([
    prisma.store.count(),
    prisma.store.count({ where: live }),
    prisma.store.groupBy({ by: ['plan'], where: live, _count: true }),
    prisma.subscription.count({ where: { status: 'PENDING' } }),
    prisma.withdrawal.aggregate({ where: { status: 'PENDING' }, _sum: { amount: true }, _count: true }),
    prisma.domainRequest.count({ where: { status: { in: ['REQUESTED', 'PURCHASED'] } } }),
    prisma.store.count({ where: { reportBlocked: true } }),
    prisma.subscription.findMany({ where: { status: 'APPROVED', reviewedAt: { gte: from } }, select: { amount: true, reviewedAt: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: from } }, select: { amount: true, commission: true, createdAt: true } }),
    prisma.store.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true } }),
    prisma.order.aggregate({ _sum: { commission: true } }),
    prisma.subscription.aggregate({ where: { status: 'APPROVED' }, _sum: { amount: true } }),
    prisma.store.aggregate({ _sum: { balance: true } }),
    prisma.store.findMany({ where: { activeUntil: { gt: now, lt: soon }, suspended: false }, orderBy: { activeUntil: 'asc' }, take: 10, include: { owner: { select: { name: true, phone: true } } } }),
    prisma.activity.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
  ]);

  // Per-day series for the charts (Lagos days)
  const days = Array.from({ length: DAYS }, (_, i) => lagosDay(new Date(from.getTime() + i * 86_400_000)));
  const series = () => new Map(days.map((d) => [d, 0]));
  const income = series(), sales = series(), signups = series();
  for (const s of subs) if (s.reviewedAt) income.set(lagosDay(s.reviewedAt), (income.get(lagosDay(s.reviewedAt)) ?? 0) + s.amount);
  for (const o of orders) {
    const d = lagosDay(o.createdAt);
    income.set(d, (income.get(d) ?? 0) + o.commission);
    sales.set(d, (sales.get(d) ?? 0) + o.amount);
  }
  for (const s of newStores) signups.set(lagosDay(s.createdAt), (signups.get(lagosDay(s.createdAt)) ?? 0) + 1);
  const toData = (m: Map<string, number>) => days.map((d) => ({ label: d.slice(5).replace('-', '/'), value: m.get(d) ?? 0 }));
  const income30 = [...income.values()].reduce((a, b) => a + b, 0);
  const sales30 = [...sales.values()].reduce((a, b) => a + b, 0);
  const planCount = (p: (typeof PLAN_ORDER)[number]) => byPlan.find((b) => b.plan === p)?._count ?? 0;

  const todo = [
    pendingSubs && { href: '/admin/subscriptions', text: `${pendingSubs} plan payment${pendingSubs === 1 ? '' : 's'} to approve` },
    pendingWithdrawals._count && { href: '/admin/withdrawals', text: `${pendingWithdrawals._count} withdrawal${pendingWithdrawals._count === 1 ? '' : 's'} to pay (${naira(pendingWithdrawals._sum.amount ?? 0)})` },
    domainReqs && { href: '/admin/domains', text: `${domainReqs} domain request${domainReqs === 1 ? '' : 's'}` },
    blocked && { href: '/admin/reports', text: `${blocked} store${blocked === 1 ? '' : 's'} paused by reports` },
  ].filter(Boolean) as { href: string; text: string }[];

  return (
    <>
      <PageTitle title="Overview">Everything happening on the site.</PageTitle>
      {todo.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {todo.map((t, i) => <Link key={t.href} href={t.href} className={`btn ${i === 0 ? 'btn-primary' : 'btn-ghost'}`}>{t.text} →</Link>)}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`Your income (${DAYS} days)`} value={naira(income30)} hint="Plans + commission" tone="success" />
        <StatCard label="Commission earned (all time)" value={naira(commissionAll._sum.commission ?? 0)} hint={`Plans all time: ${naira(subsAll._sum.amount ?? 0)}`} />
        <StatCard label={`Store sales (${DAYS} days)`} value={naira(sales30)} hint={`${orders.length} items`} />
        <StatCard label="Owed to sellers" value={naira((held._sum.balance ?? 0) + (pendingWithdrawals._sum.amount ?? 0))} hint="Balances + withdrawals waiting" tone="warn" />
      </div>

      <section className="card p-6">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-white">Your income per day</h2>
          <span className="text-sm text-muted">plan payments + your commission</span>
        </div>
        <BarChart data={toData(income)} format={naira} label="Income per day" color="#22C55E" />
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-6 text-lg font-semibold text-white">Store sales per day</h2>
          <BarChart data={toData(sales)} format={naira} label="Store sales per day" height={120} />
        </section>
        <section className="card p-6">
          <h2 className="mb-6 text-lg font-semibold text-white">New sellers per day</h2>
          <BarChart data={toData(signups)} label="New sellers per day" height={120} color="#A855F7" />
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Active stores" value={liveStores} hint={`${sellers} sellers signed up`} />
        {PLAN_ORDER.map((p) => <StatCard key={p} label={`${PLANS[p].name} stores`} value={planCount(p)} />)}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-3 text-lg font-semibold text-white">Plans ending in 5 days</h2>
          {expiring.length ? (
            <ul className="divide-y divide-line">
              {expiring.map((s) => {
                const wa = whatsappLink(s.owner.phone, `Hello ${s.owner.name}, your ${s.name} plan ends on ${formatDate(s.activeUntil!)}. Renew from Dashboard → My plan so your store stays open.`);
                return (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div><div className="text-white">{s.name}</div><div className="text-muted">{s.owner.name} · ends {formatDate(s.activeUntil!)}</div></div>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">Remind</a>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted">None.</p>
          )}
        </section>
        <section className="card p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Latest activity</h2>
            <Link href="/admin/activity" className="text-sm font-semibold text-accent-text">See all →</Link>
          </div>
          {latest.length ? (
            <ul className="space-y-2.5 text-sm">
              {latest.map((a) => (
                <li key={a.id} className="flex gap-3"><span className="w-20 shrink-0 text-xs text-muted">{formatDate(a.createdAt)}</span><span className="text-soft">{a.detail}</span></li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Nothing yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
