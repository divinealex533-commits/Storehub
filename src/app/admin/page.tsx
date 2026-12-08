import Link from 'next/link';
import PushToggle from '@/components/PushToggle';
import InstallCard from '@/components/InstallCard';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { formatDate, naira, timeAgo } from '@/lib/format';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { daily, windowStart } from '@/lib/series';
import { getSettings, whatsappLink } from '@/lib/settings';
import { checkSupplierBalance, supplierConfigured } from '@/lib/supplier';
import BarChart from '@/components/BarChart';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import Kpi, { pctChange } from '@/components/ui/Kpi';

export const dynamic = 'force-dynamic';

const RANGES = [7, 30, 90] as const;

function greeting() {
  const h = Number(new Date().toLocaleString('en-NG', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const admin = await requireAdmin();
  const r = Number((await searchParams).range);
  const DAYS: number = (RANGES as readonly number[]).includes(r) ? r : 30;
  const now = new Date();
  const from = windowStart(DAYS);
  const prevFrom = new Date(from.getTime() - DAYS * 86_400_000);
  const today = windowStart(1);
  const soon = new Date(Date.now() + 5 * 86_400_000);
  const live = { activeUntil: { gt: now }, suspended: false, reportBlocked: false };

  const [
    s, sellers, liveStores, byPlan, customers, resellers,
    pendingSubs, pendingWithdrawals, domainReqs, blocked, disputes, keyReqs, unfinished,
    subs, prevSubs, orders, prevOrders, newStores, prevStores,
    held, customerWallets, resellerWallets, topStores, topListings, payments7, expiring, latest, ypgBalance,
  ] = await Promise.all([
    getSettings(),
    prisma.store.count(),
    prisma.store.count({ where: live }),
    prisma.store.groupBy({ by: ['plan'], where: live, _count: true }),
    prisma.customer.count({ where: { resellerId: null } }),
    prisma.user.count({ where: { role: 'RESELLER' } }),
    prisma.subscription.count({ where: { status: 'PENDING' } }),
    prisma.withdrawal.aggregate({ where: { status: 'PENDING' }, _sum: { amount: true }, _count: true }),
    prisma.domainRequest.count({ where: { status: { in: ['REQUESTED', 'PURCHASED'] } } }),
    prisma.store.count({ where: { reportBlocked: true } }),
    prisma.orderProblem.count({ where: { status: 'ESCALATED' } }),
    prisma.apiKey.count({ where: { approved: false, rejectedAt: null, revokedAt: null } }),
    prisma.payment.count({ where: { status: { in: ['PENDING', 'FAILED'] }, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
    prisma.subscription.findMany({ where: { status: 'APPROVED', reviewedAt: { gte: from } }, select: { amount: true, reviewedAt: true } }),
    prisma.subscription.aggregate({ where: { status: 'APPROVED', reviewedAt: { gte: prevFrom, lt: from } }, _sum: { amount: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: from } }, select: { amount: true, commission: true, createdAt: true, listing: { select: { supplier: true } } } }),
    prisma.order.aggregate({ where: { createdAt: { gte: prevFrom, lt: from } }, _sum: { amount: true, commission: true }, _count: true }),
    prisma.store.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true } }),
    prisma.store.count({ where: { createdAt: { gte: prevFrom, lt: from } } }),
    prisma.store.aggregate({ _sum: { balance: true } }),
    prisma.customer.aggregate({ _sum: { balance: true } }),
    prisma.user.aggregate({ where: { role: 'RESELLER' }, _sum: { balance: true } }),
    prisma.order.groupBy({ by: ['storeId'], where: { createdAt: { gte: from } }, _sum: { amount: true }, _count: true, orderBy: { _sum: { amount: 'desc' } }, take: 5 }),
    prisma.order.groupBy({ by: ['listingId'], where: { createdAt: { gte: from } }, _sum: { amount: true }, _count: true, orderBy: { _count: { listingId: 'desc' } }, take: 5 }),
    prisma.payment.groupBy({ by: ['status'], where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, _count: true, _sum: { amount: true } }),
    prisma.store.findMany({ where: { activeUntil: { gt: now, lt: soon }, suspended: false }, orderBy: { activeUntil: 'asc' }, take: 8, include: { owner: { select: { name: true, phone: true } } } }),
    prisma.activity.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
    supplierConfigured() ? checkSupplierBalance() : Promise.resolve(null),
  ]);

  const [storeNames, listingNames] = await Promise.all([
    prisma.store.findMany({ where: { id: { in: topStores.map((t) => t.storeId) } }, select: { id: true, name: true, slug: true, plan: true } }),
    prisma.listing.findMany({ where: { id: { in: topListings.map((t) => t.listingId) } }, select: { id: true, title: true, supplier: true, store: { select: { name: true } } } }),
  ]);

  // Money
  const planIncome = subs.reduce((a, x) => a + x.amount, 0);
  const commission = orders.reduce((a, o) => a + o.commission, 0);
  const supplierItems = orders.filter((o) => o.listing.supplier).length;
  const supplierProfit = supplierItems * s.supplierMarkup * 100;
  const income = planIncome + commission + supplierProfit;
  const prevIncome = (prevSubs._sum.amount ?? 0) + (prevOrders._sum.commission ?? 0);
  const gmv = orders.reduce((a, o) => a + o.amount, 0);
  const todayIncome =
    subs.filter((x) => x.reviewedAt && x.reviewedAt >= today).reduce((a, x) => a + x.amount, 0) +
    orders.filter((o) => o.createdAt >= today).reduce((a, o) => a + o.commission + (o.listing.supplier ? s.supplierMarkup * 100 : 0), 0);

  const incomeSeries = daily(
    [...subs.map((x) => ({ at: x.reviewedAt!, v: x.amount })), ...orders.map((o) => ({ at: o.createdAt, v: o.commission + (o.listing.supplier ? s.supplierMarkup * 100 : 0) }))],
    DAYS,
    (x) => x.at,
    (x) => x.v,
  );
  const salesSeries = daily(orders, DAYS, (o) => o.createdAt, (o) => o.amount);
  const itemSeries = daily(orders, DAYS, (o) => o.createdAt);
  const signupSeries = daily(newStores, DAYS, (x) => x.createdAt);

  // Revenue mix (donut)
  const mix = [
    { label: 'Seller plans', value: planIncome, color: '#7C3AED' },
    { label: `${s.commissionPercent}% commission`, value: commission, color: '#22C55E' },
    { label: 'Supplier markup', value: supplierProfit, color: '#F97316' },
  ];
  const mixTotal = Math.max(1, mix.reduce((a, m) => a + m.value, 0));
  let angle = 0;
  const donut = mix.map((m) => {
    const start = angle;
    angle += (m.value / mixTotal) * 360;
    return `${m.color} ${start}deg ${angle}deg`;
  });

  const planCount = (p: (typeof PLAN_ORDER)[number]) => byPlan.find((b) => b.plan === p)?._count ?? 0;
  const maxPlan = Math.max(1, ...PLAN_ORDER.map(planCount));
  const ok7 = payments7.find((p) => p.status === 'SUCCESS');
  const total7 = payments7.reduce((a, p) => a + p._count, 0);
  const successRate = total7 ? Math.round(((ok7?._count ?? 0) / total7) * 100) : 0;
  const maxStore = Math.max(1, ...topStores.map((t) => t._sum.amount ?? 0));

  const ypgLow = ypgBalance !== null && ypgBalance < s.supplierLowBalance * 100;
  const actions = [
    { n: pendingSubs, label: 'Plan payments to approve', href: '/admin/subscriptions', icon: '💳' },
    { n: pendingWithdrawals._count, label: `Withdrawals to pay (${naira(pendingWithdrawals._sum.amount ?? 0)})`, href: '/admin/withdrawals', icon: '💸' },
    { n: disputes, label: 'Bad log disputes to decide', href: '/admin/problems', icon: '⚠️' },
    { n: domainReqs, label: 'Domain requests', href: '/admin/domains', icon: '🌐' },
    { n: blocked, label: 'Stores paused by reports', href: '/admin/reports', icon: '🚩' },
    { n: keyReqs, label: 'API keys to approve', href: '/admin/api', icon: '🧩' },
    { n: ypgLow ? 1 : 0, label: `YoungPG balance low (${naira(ypgBalance ?? 0)}): top up`, href: '/admin/supplier', icon: '🔋' },
    { n: unfinished, label: 'Unfinished payments (24h)', href: '/admin/payments?status=PENDING', icon: '🛟' },
  ].filter((a) => a.n > 0);

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#1B1747] via-panel to-[#2A1530] p-6 sm:p-8">
        <div aria-hidden="true" className="hero-blob absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/30" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm text-soft">{greeting()}, {admin.name.split(' ')[0]} 👋</p>
            <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">{s.name}</h1>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <span className="badge bg-[#0F3B2C] text-success"><span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse-dot rounded-full bg-success" />{liveStores} live stores</span>
              <span className="badge bg-white/10 text-white">{sellers} sellers</span>
              <span className="badge bg-white/10 text-white">{customers.toLocaleString()} customers</span>
              <span className="badge bg-white/10 text-white">{resellers} API resellers</span>
            </div>
          </div>
          <div>
            <p className="text-sm text-soft">Your income today</p>
            <p className="font-display text-4xl font-bold text-white">{naira(todayIncome)}</p>
            <p className="mt-1 text-xs text-muted">plans + commission + supplier markup</p>
          </div>
        </div>
      </section>

      {/* Needs action */}
      {actions.length > 0 ? (
        <section aria-label="Needs your action" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className="card flex items-center gap-3 border-warn/30 p-4 transition hover:-translate-y-0.5 hover:border-warn/60">
              <span className="emoji flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#3D2E0A] text-xl" aria-hidden="true">{a.icon}</span>
              <span className="min-w-0 flex-1 text-sm text-soft">{a.label}</span>
              <span className="rounded-full bg-warn px-2.5 py-0.5 text-sm font-bold text-ink">{a.n}</span>
            </Link>
          ))}
        </section>
      ) : (
        <p className="card flex items-center gap-3 p-4 text-sm text-success"><span aria-hidden="true">✅</span> Nothing waiting for you. All caught up.</p>
      )}

      <InstallCard />

      <PushToggle what="Plan payments to approve, withdrawal requests, bad logs sent to you, sales in your official store and a low YoungPG balance." />

      {/* Range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Last {DAYS} days</h2>
        <nav aria-label="Time range" className="flex rounded-xl border border-line2 p-1 text-sm">
          {RANGES.map((d) => (
            <Link key={d} href={d === 30 ? '/admin' : `/admin?range=${d}`} aria-current={d === DAYS ? 'true' : undefined} className={`rounded-lg px-3 py-1.5 font-medium ${d === DAYS ? 'bg-accent text-white' : 'text-soft hover:text-white'}`}>
              {d} days
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="💰" label="Your income" value={naira(income)} change={pctChange(income, prevIncome)} trend={incomeSeries.map((d) => d.value)} color="#22C55E" hint="plans + commission + markup" />
        <Kpi icon="🛒" label="Store sales" value={naira(gmv)} change={pctChange(gmv, prevOrders._sum.amount ?? 0)} trend={salesSeries.map((d) => d.value)} hint="paid by customers" />
        <Kpi icon="🧾" label="Items sold" value={orders.length.toLocaleString()} change={pctChange(orders.length, prevOrders._count)} trend={itemSeries.map((d) => d.value)} color="#F97316" hint={`${supplierItems} from YoungPG`} />
        <Kpi icon="🏪" label="New sellers" value={newStores.length.toLocaleString()} change={pctChange(newStores.length, prevStores)} trend={signupSeries.map((d) => d.value)} color="#A855F7" hint={`${sellers} in total`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <section className="card p-6">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-white">Your income per day</h2>
              <p className="text-sm text-muted">What you keep: plans, commission and supplier markup</p>
            </div>
            <div className="font-display text-2xl font-bold text-white">{naira(income)}</div>
          </div>
          {income ? <BarChart data={incomeSeries} format={naira} label="Income per day" color="#22C55E" height={190} /> : <EmptyState icon="📈" title="No income yet" text="Plan payments and sales show up here." />}
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Where it comes from</h2>
          <div className="mt-5 flex items-center gap-5">
            <div role="img" aria-label="Income by source" className="relative h-32 w-32 shrink-0 rounded-full" style={{ background: income ? `conic-gradient(${donut.join(', ')})` : 'rgba(255,255,255,0.08)' }}>
              <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-panel text-center">
                <span className="text-[10px] text-muted">{DAYS} days</span>
                <span className="font-display text-sm font-bold text-white">{naira(income)}</span>
              </div>
            </div>
            <ul className="min-w-0 space-y-2 text-sm">
              {mix.map((m) => (
                <li key={m.label}>
                  <div className="flex items-center gap-2 text-soft"><span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</div>
                  <div className="pl-[18px] font-semibold text-white">{naira(m.value)} <span className="text-xs font-normal text-muted">{Math.round((m.value / mixTotal) * 100)}%</span></div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Money on the site</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted">Owed to sellers</dt><dd className="font-semibold text-white">{naira((held._sum.balance ?? 0) + (pendingWithdrawals._sum.amount ?? 0))}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">In customers’ wallets</dt><dd className="font-semibold text-white">{naira(customerWallets._sum.balance ?? 0)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">In API resellers’ wallets</dt><dd className="font-semibold text-white">{naira(resellerWallets._sum.balance ?? 0)}</dd></div>
            <div className="flex justify-between gap-3 border-t border-line pt-3">
              <dt className="text-muted">YoungPG wallet</dt>
              <dd className={`font-semibold ${ypgLow ? 'text-warn' : 'text-white'}`}>{ypgBalance === null ? '—' : naira(ypgBalance)}</dd>
            </div>
          </dl>
          {ypgLow && <Link href="/admin/supplier" className="mt-3 block text-xs text-warn">Low: top up YoungPG so supplier sales don’t fail →</Link>}
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Payments (7 days)</h2>
          <div className="mt-4 flex items-end gap-2">
            <span className="font-display text-4xl font-bold text-white">{successRate}%</span>
            <span className="pb-1.5 text-sm text-muted">paid successfully</span>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-success" style={{ width: `${successRate}%` }} /></div>
          <ul className="mt-4 space-y-1.5 text-sm">
            {(['SUCCESS', 'PENDING', 'FAILED'] as const).map((st) => {
              const g = payments7.find((p) => p.status === st);
              return (
                <li key={st} className="flex justify-between"><span className="text-muted">{st === 'SUCCESS' ? 'Credited' : st === 'PENDING' ? 'Not finished' : 'Closed / failed'}</span><span className="text-soft">{g?._count ?? 0} · {naira(g?._sum.amount ?? 0)}</span></li>
              );
            })}
          </ul>
          <Link href="/admin/payments" className="mt-4 inline-block text-sm font-semibold text-accent-text">Payment recovery →</Link>
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Stores by plan</h2>
          <ul className="mt-4 space-y-3">
            {PLAN_ORDER.map((p) => (
              <li key={p}>
                <div className="flex justify-between text-sm"><span className="text-soft">{PLANS[p].name}</span><span className="font-semibold text-white">{planCount(p)}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-gradient-to-r from-accent to-[#F97316]" style={{ width: `${(planCount(p) / maxPlan) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted">{liveStores} open of {sellers} stores · {sellers - liveStores} closed or not paid yet</p>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Top stores</h2>
            <Link href="/admin/sellers" className="text-sm font-semibold text-accent-text">All stores →</Link>
          </div>
          {topStores.length ? (
            <ol className="space-y-4">
              {topStores.map((t, i) => {
                const st = storeNames.find((x) => x.id === t.storeId);
                return (
                  <li key={t.storeId} className="flex items-center gap-3">
                    <span className="w-5 text-sm font-bold text-muted">{i + 1}</span>
                    <Avatar name={st?.name ?? '?'} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2 text-sm"><span className="truncate text-white">{st?.name ?? 'Store'}</span><span className="shrink-0 font-semibold text-white">{naira(t._sum.amount ?? 0)}</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${((t._sum.amount ?? 0) / maxStore) * 100}%` }} /></div>
                      <div className="mt-0.5 text-xs text-muted">{t._count} items · {st?.plan ? PLANS[st.plan].name : 'No plan'}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState icon="🏆" title="No sales yet" text="The best-selling stores appear here." />
          )}
        </section>
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Best-selling products</h2>
          {topListings.length ? (
            <ol className="divide-y divide-line">
              {topListings.map((t, i) => {
                const l = listingNames.find((x) => x.id === t.listingId);
                return (
                  <li key={t.listingId} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="w-5 font-bold text-muted">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-white">{l?.title ?? 'Removed product'}</div>
                      <div className="text-xs text-muted">{l?.store.name}{l?.supplier ? ' · YoungPG' : ''}</div>
                    </div>
                    <div className="text-right"><div className="font-semibold text-white">{t._count} sold</div><div className="text-xs text-muted">{naira(t._sum.amount ?? 0)}</div></div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState icon="🔥" title="No sales yet" text="Top products appear here." />
          )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-3 text-lg font-semibold text-white">Plans ending in 5 days</h2>
          {expiring.length ? (
            <ul className="divide-y divide-line">
              {expiring.map((st) => {
                const wa = whatsappLink(st.owner.phone, `Hello ${st.owner.name}, your ${st.name} plan ends on ${formatDate(st.activeUntil!)}. Renew from Dashboard → My plan so your store stays open.`);
                return (
                  <li key={st.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div><div className="text-white">{st.name}</div><div className="text-muted">{st.owner.name} · ends {formatDate(st.activeUntil!)}</div></div>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">Remind</a>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">None.</p>
          )}
        </section>
        <section className="card p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Live activity</h2>
            <Link href="/admin/activity" className="text-sm font-semibold text-accent-text">See all →</Link>
          </div>
          {latest.length ? (
            <ol className="relative space-y-3 border-l border-line pl-4">
              {latest.map((a) => (
                <li key={a.id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-panel bg-accent" aria-hidden="true" />
                  <p className="text-soft">{a.detail}</p>
                  <p className="text-xs text-muted">{timeAgo(a.createdAt)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">Nothing yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
