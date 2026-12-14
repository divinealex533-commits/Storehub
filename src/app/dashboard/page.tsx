import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira, timeAgo } from '@/lib/format';
import { daysLeft, features, PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { storeHref } from '@/lib/store';
import { openReportsWhere } from '@/lib/reports';
import { daily, windowStart } from '@/lib/series';
import BarChart from '@/components/BarChart';
import BoostBanner from '@/components/BoostBanner';
import PushToggle from '@/components/PushToggle';
import InstallCard from '@/components/InstallCard';
import CopyButton from '@/components/CopyButton';
import ListingThumb from '@/components/ListingThumb';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import Kpi, { pctChange } from '@/components/ui/Kpi';
import { levelInfo, nextLevel, storeLevelStats } from '@/lib/sellerLevel';

export const dynamic = 'force-dynamic';

const RANGES = [7, 30, 90] as const;

function greeting() {
  const h = Number(new Date().toLocaleString('en-NG', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default async function SellerOverview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { user, store } = await requireSeller();
  const f = features(store);
  const r = Number((await searchParams).range);
  const DAYS: number = (RANGES as readonly number[]).includes(r) ? r : 30;
  const from = windowStart(DAYS);
  const prevFrom = new Date(from.getTime() - DAYS * 86_400_000);
  const [s, pendingSub, listings, stock, orders30, prev30, customersAll, newCustomers, prevCustomers, withdrawing, openReports, recent, stockByListing, top, rating] = await Promise.all([
    getSettings(),
    prisma.subscription.findFirst({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.listing.findMany({ where: { storeId: store.id, active: true }, select: { id: true, title: true, platform: true, imageAt: true, price: true } }),
    prisma.credential.count({ where: { storeId: store.id, status: 'AVAILABLE' } }),
    prisma.order.findMany({ where: { storeId: store.id, createdAt: { gte: from } }, select: { amount: true, sellerAmount: true, createdAt: true, customerId: true, source: true, listing: { select: { platform: true } } } }),
    prisma.order.aggregate({ where: { storeId: store.id, createdAt: { gte: prevFrom, lt: from } }, _sum: { sellerAmount: true, amount: true }, _count: true }),
    prisma.customer.count({ where: { storeId: store.id } }),
    prisma.customer.count({ where: { storeId: store.id, createdAt: { gte: from } } }),
    prisma.customer.count({ where: { storeId: store.id, createdAt: { gte: prevFrom, lt: from } } }),
    prisma.withdrawal.findFirst({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.report.count({ where: openReportsWhere(store) }),
    prisma.order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 7, include: { listing: { select: { id: true, title: true, platform: true, imageAt: true } }, customer: { select: { name: true } } } }),
    prisma.credential.groupBy({ by: ['listingId'], where: { storeId: store.id, status: 'AVAILABLE' }, _count: true }),
    prisma.order.groupBy({ by: ['listingId'], where: { storeId: store.id, createdAt: { gte: from } }, _sum: { amount: true }, _count: true, orderBy: { _sum: { amount: 'desc' } }, take: 5 }),
    prisma.review.aggregate({ where: { storeId: store.id, hidden: false }, _avg: { rating: true }, _count: true }),
  ]);
  const [activity, walletHeld, repeatBuyers, openProblems] = await Promise.all([
    prisma.activity.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, detail: true, createdAt: true, action: true } }),
    prisma.customer.aggregate({ where: { storeId: store.id }, _sum: { balance: true } }),
    prisma.order.groupBy({ by: ['customerId'], where: { storeId: store.id }, _count: true, having: { customerId: { _count: { gt: 1 } } } }),
    prisma.orderProblem.count({ where: { storeId: store.id, status: { in: ['OPEN', 'DECLINED', 'ESCALATED'] } } }),
  ]);
  const left = daysLeft(store.activeUntil);
  const link = store.customDomain ? `https://${store.customDomain}` : storeHref(store);
  const stockOf = (id: string) => stockByListing.find((x) => x.listingId === id)?._count ?? 0;
  const lowStock = listings.filter((l) => stockOf(l.id) <= store.lowStockAt).sort((a, b) => stockOf(a.id) - stockOf(b.id));

  const salesSeries = daily(orders30, DAYS, (o) => o.createdAt, (o) => o.amount);
  const earnSeries = daily(orders30, DAYS, (o) => o.createdAt, (o) => o.sellerAmount);
  const itemSeries = daily(orders30, DAYS, (o) => o.createdAt);
  const earned30 = orders30.reduce((a, o) => a + o.sellerAmount, 0);
  const sales30 = orders30.reduce((a, o) => a + o.amount, 0);
  const buyers30 = new Set(orders30.map((o) => o.customerId)).size;
  const topListings = top.map((t) => ({ ...t, listing: listings.find((l) => l.id === t.listingId) }));

  // Today vs yesterday (Lagos time)
  const lagosDay = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
  const todayKey = lagosDay(new Date());
  const yKey = lagosDay(new Date(Date.now() - 86_400_000));
  const todayOrders = orders30.filter((o) => lagosDay(o.createdAt) === todayKey);
  const yOrders = orders30.filter((o) => lagosDay(o.createdAt) === yKey);
  const todaySales = todayOrders.reduce((a, o) => a + o.amount, 0);
  const ySales = yOrders.reduce((a, o) => a + o.amount, 0);

  // Insights
  const aov = orders30.length ? Math.round(sales30 / orders30.length) : 0;
  const totalBuyers = customersAll || 1;
  const repeatRate = Math.round((repeatBuyers.length / totalBuyers) * 100);
  const apiSales = orders30.filter((o) => o.source === 'api').reduce((a, o) => a + o.amount, 0);
  const hours = Array.from({ length: 24 }, (_, h) => orders30.filter((o) => (o.createdAt.getUTCHours() + 1) % 24 === h).length);
  const maxHour = Math.max(1, ...hours);
  const bestHour = hours.indexOf(Math.max(...hours));
  const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
  const platforms = Object.entries(
    orders30.reduce<Record<string, number>>((m, o) => ((m[o.listing.platform] = (m[o.listing.platform] ?? 0) + o.amount), m), {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxPlatform = Math.max(1, ...platforms.map((p) => p[1]));

  // Store health: 100 minus what needs fixing
  const health: { label: string; ok: boolean; cost: number }[] = [
    { label: 'Logs in stock', ok: stock > 0, cost: 25 },
    { label: 'No products running low', ok: lowStock.length === 0, cost: Math.min(15, lowStock.length * 3) },
    { label: 'No bad log reports waiting', ok: openProblems === 0, cost: Math.min(30, openProblems * 10) },
    { label: 'Few customer reports', ok: openReports < 3, cost: Math.min(20, openReports * 4) },
    { label: 'Rating 4★ or more', ok: !rating._count || (rating._avg.rating ?? 0) >= 4, cost: 10 },
    { label: 'Bank details added', ok: Boolean(store.accountNumber), cost: 10 },
    { label: 'Plan not about to end', ok: !f.live || left > 5, cost: 10 },
  ];
  const score = Math.max(0, 100 - health.filter((h) => !h.ok).reduce((a, h) => a + h.cost, 0));
  const scoreColor = score >= 80 ? '#22C55E' : score >= 50 ? '#F59E0B' : '#EF4444';
  const maxTop = Math.max(1, ...top.map((t) => t._sum.amount ?? 0));

  // The setup guide: each step says what to do and links straight to it.
  const steps = [
    { done: f.live || Boolean(pendingSub), label: 'Choose a plan', hint: 'Pay online and your store opens instantly.', href: '/dashboard/subscribe' },
    { done: Boolean(store.accountNumber), label: 'Add your bank', hint: 'Your withdrawals are paid into it.', href: '/dashboard/store' },
    { done: listings.length > 0, label: 'Create a product', hint: 'Name, category and price.', href: '/dashboard/listings' },
    { done: stock > 0, label: 'Add logs', hint: 'Paste the logins to sell.', href: '/dashboard/logs' },
    { done: store.domainChoice === 'SITE' || Boolean(store.customDomain), label: 'Pick your address', hint: 'Our link or your own domain.', href: '/dashboard/domain' },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);

  // Things that need the seller's attention right now, most urgent first.
  const todo: { icon: string; text: string; href: string; cta: string; tone: 'warn' | 'danger' }[] = [];
  if (store.reportBlocked) todo.push({ icon: '🚩', text: `Your store is paused: customers reported it ${s.reportLimit} times. Pay the ${naira(store.reportFeeDue)} fee to reopen it now.`, href: '/dashboard/reports', cta: 'Pay fee', tone: 'danger' });
  const waitingProblems = await prisma.orderProblem.count({ where: { storeId: store.id, status: { in: ['OPEN', 'DECLINED', 'ESCALATED'] } } });
  if (waitingProblems) todo.push({ icon: '⚠️', text: `${waitingProblems} buyer${waitingProblems === 1 ? ' says a log doesn’t' : 's say logs don’t'} work. Replace or refund before the deadline.`, href: '/dashboard/problems', cta: 'Answer', tone: 'danger' });
  if (store.suspended) todo.push({ icon: '⛔', text: 'Your store has been suspended by the admin. Please contact support.', href: '/dashboard', cta: 'OK', tone: 'danger' });
  if (!f.live && !store.suspended && !store.reportBlocked) {
    todo.push(
      pendingSub
        ? { icon: '⏳', text: `Your ${PLANS[pendingSub.plan].name} payment is waiting for the admin to confirm.`, href: '/dashboard/subscribe', cta: 'View', tone: 'warn' }
        : { icon: '🔒', text: store.activeUntil ? 'Your plan has ended and your store is closed.' : 'Your store isn’t open yet.', href: '/dashboard/subscribe', cta: store.activeUntil ? 'Renew' : 'Choose a plan', tone: 'warn' },
    );
  }
  if (f.live && left <= 5) todo.push({ icon: '📅', text: `Your plan ends in ${left} day${left === 1 ? '' : 's'}. Renew so your store doesn’t close.`, href: '/dashboard/subscribe', cta: 'Renew', tone: 'warn' });
  if (!store.reportBlocked && s.reportLimit > 0 && openReports >= Math.max(1, s.reportLimit - 3)) todo.push({ icon: '🚩', text: `${openReports} of ${s.reportLimit} customer reports. At ${s.reportLimit} your store is paused.`, href: '/dashboard/reports', cta: 'See reports', tone: 'warn' });
  if (f.live && lowStock.length) todo.push({ icon: '📦', text: `${lowStock.length} product${lowStock.length === 1 ? ' is' : 's are'} low on stock.`, href: '/dashboard/logs', cta: 'Add logs', tone: 'warn' });

  const quick = [
    { icon: '🏷️', label: 'New product', href: '/dashboard/listings' },
    { icon: '🔑', label: 'Add logs', href: '/dashboard/logs' },
    { icon: '💸', label: 'Withdraw', href: '/dashboard/earnings' },
    { icon: '🧾', label: 'Orders', href: '/dashboard/orders' },
    { icon: '👥', label: 'Customers', href: '/dashboard/customers' },
    { icon: '⚙️', label: 'Settings', href: '/dashboard/store' },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#1B1747] via-panel to-[#0F2A2A] p-6 sm:p-8">
        <div aria-hidden="true" className="hero-blob absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/30" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm text-soft">{greeting()}, {user.name.split(' ')[0]} 👋</p>
            <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">{store.name}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className={`badge ${f.live ? 'bg-[#0F3B2C] text-success' : 'bg-[#3D2E0A] text-warn'}`}>
                <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${f.live ? 'animate-pulse-dot bg-success' : 'bg-warn'}`} />
                {f.live ? 'Store open' : 'Store closed'}
              </span>
              {f.live && store.plan && <span className="badge bg-white/10 text-white">{PLANS[store.plan].name} plan · {left} days left</span>}
              {rating._count > 0 && <span className="badge bg-white/10 text-warn">★ {(rating._avg.rating ?? 0).toFixed(1)} <span className="ml-1 text-muted">({rating._count})</span></span>}
            </div>
          </div>
          <div className="w-full sm:w-auto">
            <p className="text-sm text-soft">Balance to withdraw</p>
            <p className="font-display text-4xl font-bold text-white">{naira(store.balance)}</p>
            <div className="mt-3 flex gap-2">
              <Link href="/dashboard/earnings" className="btn btn-primary btn-sm">Withdraw</Link>
              <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm bg-white/5">View store <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
            </div>
            {withdrawing && <p className="mt-2 text-xs text-muted">{naira(withdrawing.amount)} on its way to your bank</p>}
          </div>
        </div>
      </section>

      <InstallCard />

      <PushToggle what="Get a notification the moment you make a sale or a buyer reports a bad log, even when the site is closed." />

      <BoostBanner url={s.boostingUrl} />

      {/* Attention */}
      {todo.length > 0 && (
        <section aria-label="Needs your attention" className="space-y-2">
          {todo.map((t) => (
            <div key={t.text} className={`card flex flex-wrap items-center gap-3 px-4 py-3 ${t.tone === 'danger' ? 'border-danger/50 bg-[#3A1520]/30' : 'border-warn/30'}`}>
              <span className="emoji text-xl" aria-hidden="true">{t.icon}</span>
              <p className={`min-w-0 flex-1 text-sm ${t.tone === 'danger' ? 'text-danger' : 'text-soft'}`}>{t.text}</p>
              <Link href={t.href} className="btn btn-primary btn-sm">{t.cta}</Link>
            </div>
          ))}
        </section>
      )}

      {/* Setup */}
      {doneCount < steps.length && (
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Set up your store</h2>
              <p className="text-sm text-muted">{doneCount} of {steps.length} done</p>
            </div>
            {next && <Link href={next.href} className="btn btn-primary">{next.label} →</Link>}
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Setup progress">
            <div className="h-full rounded-full bg-gradient-to-r from-accent to-[#22D3EE]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="mt-5 grid gap-2 sm:grid-cols-5">
            {steps.map((st, i) => (
              <li key={st.label}>
                <Link href={st.href} className={`block h-full rounded-xl border p-3 transition hover:border-line2 ${st.done ? 'border-line bg-panel2/40' : st === next ? 'border-accent bg-accent/10' : 'border-line'}`}>
                  <div className="flex items-center gap-2">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${st.done ? 'bg-success text-ink' : 'border border-line2 text-muted'}`}>{st.done ? '✓' : i + 1}</span>
                    <span className={`text-sm font-semibold ${st.done ? 'text-muted line-through' : 'text-white'}`}>{st.label}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-muted">{st.hint}</p>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Range + today */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span className="text-muted">Today: <b className="text-white">{naira(todaySales)}</b> from {todayOrders.length} item{todayOrders.length === 1 ? '' : 's'}</span>
          <span className="text-muted">Yesterday: <b className="text-soft">{naira(ySales)}</b></span>
        </div>
        <nav aria-label="Time range" className="flex rounded-xl border border-line2 p-1 text-sm">
          {RANGES.map((d) => (
            <Link key={d} href={d === 30 ? '/dashboard' : `/dashboard?range=${d}`} aria-current={d === DAYS ? 'true' : undefined} className={`rounded-lg px-3 py-1.5 font-medium ${d === DAYS ? 'bg-accent text-white' : 'text-soft hover:text-white'}`}>
              {d} days
            </Link>
          ))}
        </nav>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="💰" label={`Earned (${DAYS} days)`} value={naira(earned30)} change={pctChange(earned30, prev30._sum.sellerAmount ?? 0)} trend={earnSeries.map((d) => d.value)} color="#22C55E" hint={`from ${naira(sales30)} in sales`} />
        <Kpi icon="🧾" label="Items sold" value={orders30.length.toLocaleString()} change={pctChange(orders30.length, prev30._count)} trend={itemSeries.map((d) => d.value)} hint={`${buyers30} buyer${buyers30 === 1 ? '' : 's'}`} />
        <Kpi icon="👥" label="New customers" value={newCustomers.toLocaleString()} change={pctChange(newCustomers, prevCustomers)} hint={`${customersAll.toLocaleString()} in total`} color="#A855F7" />
        <Kpi icon="🔑" label="Logs in stock" value={stock.toLocaleString()} hint={lowStock.length ? <span className="text-warn">{lowStock.length} product{lowStock.length === 1 ? '' : 's'} running low</span> : `${listings.length} live product${listings.length === 1 ? '' : 's'}`} />
      </div>

      {/* Chart + quick actions */}
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <section className="card p-6">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-white">Sales</h2>
              <p className="text-sm text-muted">Last {DAYS} days, per day</p>
            </div>
            <div className="text-right">
              <div className="font-display text-2xl font-bold text-white">{naira(sales30)}</div>
              <div className="text-xs text-muted">{orders30.length} items</div>
            </div>
          </div>
          {orders30.length ? <BarChart data={salesSeries} format={naira} label="Sales per day" height={180} /> : <EmptyState icon="📈" title="No sales yet" text="Your daily sales chart appears here after your first order." />}
        </section>
        <LevelCard storeId={store.id} level={store.level} />
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Quick actions</h2>
          <div className="grid grid-cols-3 gap-2">
            {quick.map((q) => (
              <Link key={q.label} href={q.href} className="flex flex-col items-center gap-1.5 rounded-xl border border-line p-3 text-center text-xs font-medium text-soft transition hover:border-accent/60 hover:bg-accent/10 hover:text-white">
                <span className="emoji text-2xl" aria-hidden="true">{q.icon}</span>{q.label}
              </Link>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-line2 bg-panel2 p-3">
            <div className="text-xs text-muted">Your store link</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-sm text-soft">{link}</span>
              <CopyButton value={link} label="Store link" />
            </div>
          </div>
        </section>
      </div>

      {/* Insights */}
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Store health</h2>
          <div className="mt-4 flex items-center gap-5">
            <div
              role="img"
              aria-label={`Store health ${score} out of 100`}
              className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full"
              style={{ background: `conic-gradient(${scoreColor} ${score * 3.6}deg, rgba(255,255,255,0.08) 0)` }}
            >
              <div className="flex h-[76px] w-[76px] flex-col items-center justify-center rounded-full bg-panel">
                <span className="font-display text-2xl font-bold text-white">{score}</span>
                <span className="text-[10px] text-muted">/ 100</span>
              </div>
            </div>
            <ul className="min-w-0 space-y-1 text-xs">
              {health.map((h) => (
                <li key={h.label} className={h.ok ? 'text-muted' : 'text-warn'}>{h.ok ? '✓' : '✗'} {h.label}</li>
              ))}
            </ul>
          </div>
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Busiest hours</h2>
          <p className="text-sm text-muted">{orders30.length ? <>Most sales around <b className="text-white">{hourLabel(bestHour)}</b>. Share your link just before.</> : 'Appears after your first sales.'}</p>
          <div className="mt-4 flex h-20 items-end gap-[3px]" role="img" aria-label={`Sales by hour of day, busiest at ${hourLabel(bestHour)}`}>
            {hours.map((n, h) => (
              <div key={h} title={`${hourLabel(h)}: ${n}`} className={`flex-1 rounded-t ${h === bestHour && n ? 'bg-accent' : 'bg-white/15'}`} style={{ height: `${Math.max(4, (n / maxHour) * 100)}%` }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span></div>
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Buyers</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-muted">Average order</dt><dd className="font-display text-xl font-bold text-white">{naira(aov)}</dd></div>
            <div><dt className="text-muted">Come back to buy again</dt><dd className="font-display text-xl font-bold text-white">{repeatRate}%</dd></div>
            <div><dt className="text-muted">In customers’ wallets</dt><dd className="font-display text-xl font-bold text-white">{naira(walletHeld._sum.balance ?? 0)}</dd></div>
            <div><dt className="text-muted">Sold through API</dt><dd className="font-display text-xl font-bold text-white">{sales30 ? Math.round((apiSales / sales30) * 100) : 0}%</dd></div>
          </dl>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Sales by platform <span className="text-sm font-normal text-muted">· {DAYS} days</span></h2>
          {platforms.length ? (
            <ul className="space-y-3">
              {platforms.map(([name, amt]) => (
                <li key={name}>
                  <div className="flex justify-between text-sm"><span className="text-white">{name}</span><span className="text-muted">{naira(amt)}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-gradient-to-r from-accent to-[#F97316]" style={{ width: `${(amt / maxPlatform) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="📊" title="No sales yet" text="See which platforms sell best here." />
          )}
        </section>
        <section className="card p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Live activity</h2>
            <span className="flex items-center gap-1.5 text-xs text-muted"><span className="animate-pulse-dot h-2 w-2 rounded-full bg-success" />live</span>
          </div>
          {activity.length ? (
            <ol className="relative space-y-3 border-l border-line pl-4">
              {activity.map((a) => (
                <li key={a.id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-panel bg-accent" aria-hidden="true" />
                  <p className="text-soft">{a.detail}</p>
                  <p className="text-xs text-muted">{timeAgo(a.createdAt)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon="⚡" title="Nothing yet" text="Sales, top-ups and reports appear here as they happen." />
          )}
        </section>
      </div>

      {/* Recent + top products */}
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <section className="card p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Latest orders</h2>
            <Link href="/dashboard/orders" className="text-sm font-semibold text-accent-text">See all →</Link>
          </div>
          {recent.length ? (
            <ul className="divide-y divide-line">
              {recent.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-3">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg"><ListingThumb id={o.listing.id} imageAt={o.listing.imageAt} platform={o.listing.platform} className="text-sm" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-white">{o.listing.title}</div>
                    <div className="flex items-center gap-1.5 text-xs text-muted"><Avatar name={o.customer.name} size={16} /> {o.customer.name} · {timeAgo(o.createdAt)}{o.source === 'api' && ' · API'}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold text-success">+{naira(o.sellerAmount)}</div>
                    <div className="text-xs text-muted">{naira(o.amount)}</div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="🧾" title="No orders yet" text="Share your store link to get your first customer." />
          )}
        </section>
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Top products <span className="text-sm font-normal text-muted">· {DAYS} days</span></h2>
          {topListings.length ? (
            <ol className="space-y-4">
              {topListings.map((t, i) => (
                <li key={t.listingId}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><span className="w-4 text-muted">{i + 1}</span><span className="truncate text-white">{t.listing?.title ?? 'Removed product'}</span></span>
                    <span className="shrink-0 text-muted">{t._count} sold · <b className="text-white">{naira(t._sum.amount ?? 0)}</b></span>
                  </div>
                  <div className="ml-6 mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-gradient-to-r from-accent to-[#22D3EE]" style={{ width: `${((t._sum.amount ?? 0) / maxTop) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon="🏆" title="No best sellers yet" text="Your top products show up here." />
          )}
          {lowStock.length > 0 && f.live && (
            <div className="mt-6 border-t border-line pt-4">
              <h3 className="mb-2 text-sm font-semibold text-white">Running low</h3>
              <ul className="space-y-1.5">
                {lowStock.slice(0, 5).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-soft">{l.title}</span>
                    <Link href={`/dashboard/logs?listing=${l.id}`} className={`badge ${stockOf(l.id) ? 'bg-[#3D2E0A] text-warn' : 'bg-[#3A1520] text-danger'}`}>{stockOf(l.id) ? `${stockOf(l.id)} left` : 'Sold out'} · add</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {store.activeUntil && <p className="text-center text-xs text-muted">Plan {f.live ? 'renews / ends' : 'ended'} {formatDate(store.activeUntil)} · <Link href="/dashboard/subscribe" className="text-accent-text">Manage plan</Link></p>}
    </>
  );
}

/** 🏅 Seller level and what's needed for the next one. */
async function LevelCard({ storeId, level }: { storeId: string; level: number }) {
  const st = await storeLevelStats(storeId);
  const now = levelInfo(level);
  const next = nextLevel(level, st.sold);
  const pct = next ? Math.min(100, Math.round((st.sold / next.sold) * 100)) : 100;
  return (
    <section className="card space-y-3 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Seller level</h2>
          <p className="text-sm text-muted">Higher levels get a badge and show first on the marketplace.</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${now ? now.cls : 'bg-line text-soft'}`}>{now ? `${now.emoji} ${now.name}` : 'New seller'}</span>
      </div>
      <div className="text-sm text-soft">
        {st.sold.toLocaleString()} sales · {st.ratings ? `${(st.avg ?? 0).toFixed(1)}★ from ${st.ratings} rating${st.ratings === 1 ? '' : 's'}` : 'no ratings yet'}
      </div>
      {next ? (
        <>
          <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true"><div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
          <p className="text-sm text-muted">
            {next.need > 0 ? `${next.need.toLocaleString()} more sales` : 'Sales target reached'} for {next.emoji} {next.name}
            {st.ratings >= 3 ? `, with ratings of ${next.rating}★ or more` : ''}. Levels update every hour.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted">Top level reached. Keep your ratings at {now?.rating}★ or more to stay here.</p>
      )}
    </section>
  );
}
