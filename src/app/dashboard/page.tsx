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
import CopyButton from '@/components/CopyButton';
import ListingThumb from '@/components/ListingThumb';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import Kpi, { pctChange } from '@/components/ui/Kpi';

export const dynamic = 'force-dynamic';

const DAYS = 30;

function greeting() {
  const h = Number(new Date().toLocaleString('en-NG', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default async function SellerOverview() {
  const { user, store } = await requireSeller();
  const f = features(store);
  const from = windowStart(DAYS);
  const prevFrom = new Date(from.getTime() - DAYS * 86_400_000);
  const [s, pendingSub, listings, stock, orders30, prev30, customersAll, newCustomers, prevCustomers, withdrawing, openReports, recent, stockByListing, top, rating] = await Promise.all([
    getSettings(),
    prisma.subscription.findFirst({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.listing.findMany({ where: { storeId: store.id, active: true }, select: { id: true, title: true, platform: true, imageAt: true, price: true } }),
    prisma.credential.count({ where: { storeId: store.id, status: 'AVAILABLE' } }),
    prisma.order.findMany({ where: { storeId: store.id, createdAt: { gte: from } }, select: { amount: true, sellerAmount: true, createdAt: true, customerId: true } }),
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
