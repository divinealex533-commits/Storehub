import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { daysLeft, features, PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { storeHref } from '@/lib/store';
import { openReportsWhere } from '@/lib/reports';
import CopyButton from '@/components/CopyButton';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const dynamic = 'force-dynamic';

export default async function SellerOverview() {
  const { store } = await requireSeller();
  const f = features(store);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [s, pendingSub, listings, stock, sales30, salesAll, customers, withdrawing, openReports, recent, stockByListing] = await Promise.all([
    getSettings(),
    prisma.subscription.findFirst({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.listing.findMany({ where: { storeId: store.id, active: true }, select: { id: true, title: true } }),
    prisma.credential.count({ where: { storeId: store.id, status: 'AVAILABLE' } }),
    prisma.order.aggregate({ where: { storeId: store.id, createdAt: { gte: since } }, _sum: { amount: true }, _count: true }),
    prisma.order.aggregate({ where: { storeId: store.id }, _sum: { amount: true }, _count: true }),
    prisma.customer.count({ where: { storeId: store.id } }),
    prisma.withdrawal.findFirst({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.report.count({ where: openReportsWhere(store) }),
    prisma.order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 6, include: { listing: { select: { title: true } }, customer: { select: { name: true } } } }),
    prisma.credential.groupBy({ by: ['listingId'], where: { storeId: store.id, status: 'AVAILABLE' }, _count: true }),
  ]);
  const left = daysLeft(store.activeUntil);
  const link = store.customDomain ? `https://${store.customDomain}` : storeHref(store);
  const stockOf = (id: string) => stockByListing.find((x) => x.listingId === id)?._count ?? 0;
  const lowStock = listings.filter((l) => stockOf(l.id) <= store.lowStockAt).sort((a, b) => stockOf(a.id) - stockOf(b.id));

  // The setup guide: each step says what to do and links straight to it.
  const steps = [
    { done: f.live || Boolean(pendingSub), label: 'Choose a plan and pay', hint: 'Your store opens once the admin confirms your payment.', href: '/dashboard/subscribe' },
    { done: Boolean(store.accountNumber), label: 'Add your bank account', hint: 'Your withdrawals are paid into it.', href: '/dashboard/store' },
    { done: listings.length > 0, label: 'Create your first product', hint: 'Give it a name, category and price.', href: '/dashboard/listings' },
    { done: stock > 0, label: 'Add logs to sell', hint: 'Paste the logins for your product.', href: '/dashboard/logs' },
    { done: store.domainChoice === 'SITE' || Boolean(store.customDomain), label: 'Pick your store address', hint: 'Use our link or ask for your own domain.', href: '/dashboard/domain' },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);

  // Things that need the seller's attention right now, most urgent first.
  const todo: { text: string; href: string; cta: string; tone: 'warn' | 'danger' }[] = [];
  if (store.reportBlocked) todo.push({ text: `Your store is paused: customers reported it ${s.reportLimit} times. Pay the ${naira(store.reportFeeDue)} fee to reopen it now.`, href: '/dashboard/reports', cta: 'Pay fee', tone: 'danger' });
  if (store.suspended) todo.push({ text: 'Your store has been suspended by the admin. Please contact support.', href: '/dashboard', cta: 'OK', tone: 'danger' });
  if (!f.live && !store.suspended && !store.reportBlocked) {
    todo.push(
      pendingSub
        ? { text: `Your ${PLANS[pendingSub.plan].name} payment is waiting for the admin to confirm.`, href: '/dashboard/subscribe', cta: 'View', tone: 'warn' }
        : { text: store.activeUntil ? 'Your plan has ended and your store is closed.' : 'Your store isn’t open yet.', href: '/dashboard/subscribe', cta: store.activeUntil ? 'Renew' : 'Choose a plan', tone: 'warn' },
    );
  }
  if (f.live && left <= 5) todo.push({ text: `Your plan ends in ${left} day${left === 1 ? '' : 's'}. Renew so your store doesn’t close.`, href: '/dashboard/subscribe', cta: 'Renew', tone: 'warn' });
  if (!store.reportBlocked && s.reportLimit > 0 && openReports >= Math.max(1, s.reportLimit - 3)) todo.push({ text: `${openReports} of ${s.reportLimit} customer reports. At ${s.reportLimit} your store is paused.`, href: '/dashboard/reports', cta: 'See reports', tone: 'warn' });
  if (f.live && lowStock.length) todo.push({ text: `${lowStock.length} product${lowStock.length === 1 ? ' is' : 's are'} low on stock.`, href: '/dashboard/logs', cta: 'Add logs', tone: 'warn' });

  return (
    <>
      <PageTitle title={`Welcome, ${store.name}`}>Everything about your store in one place.</PageTitle>

      {todo.length > 0 && (
        <section aria-label="Needs your attention" className="space-y-2">
          {todo.map((t) => (
            <div key={t.text} className={`card flex flex-wrap items-center justify-between gap-3 px-5 py-3 ${t.tone === 'danger' ? 'border-danger/50' : 'border-warn/40'}`}>
              <p className={t.tone === 'danger' ? 'text-danger' : 'text-soft'}>{t.text}</p>
              <Link href={t.href} className="btn btn-primary btn-sm">{t.cta}</Link>
            </div>
          ))}
        </section>
      )}

      {doneCount < steps.length && (
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Set up your store</h2>
              <p className="text-sm text-muted">{doneCount} of {steps.length} done{next ? ` · next: ${next.label.toLowerCase()}` : ''}</p>
            </div>
            {next && <Link href={next.href} className="btn btn-primary">{next.label} →</Link>}
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Setup progress">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Plan" value={f.live && store.plan ? PLANS[store.plan].name : 'Inactive'} hint={store.activeUntil ? `${f.live ? `${left} days left · ends` : 'Ended'} ${formatDate(store.activeUntil)}` : 'No plan yet'} tone={f.live ? 'success' : 'warn'} />
        <StatCard label="Sales (30 days)" value={naira(sales30._sum.amount ?? 0)} hint={`${sales30._count} items · ${naira(salesAll._sum.amount ?? 0)} all time`} />
        <StatCard label="Logs in stock" value={stock.toLocaleString()} hint={`${listings.length} live product${listings.length === 1 ? '' : 's'}`} tone={stock ? undefined : 'warn'} />
        <StatCard label="Balance to withdraw" value={naira(store.balance)} hint={withdrawing ? `${naira(withdrawing.amount)} on its way to your bank` : `${customers.toLocaleString()} customers`} tone="success" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Your store link</h2>
          <p className="mt-1 text-sm text-muted">Share this with your customers.</p>
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-line2 bg-panel2 px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-soft">{link}</span>
            <CopyButton value={link} label="Store link" />
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white" aria-label="Open store">
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
          {lowStock.length > 0 && f.live && (
            <>
              <h3 className="mt-6 font-semibold text-white">Running low</h3>
              <ul className="mt-2 space-y-1.5">
                {lowStock.slice(0, 6).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-soft">{l.title}</span>
                    <Link href={`/dashboard/logs?listing=${l.id}`} className={`badge ${stockOf(l.id) ? 'bg-[#3D2E0A] text-warn' : 'bg-[#3A1520] text-danger'}`}>
                      {stockOf(l.id) ? `${stockOf(l.id)} left · add` : 'Sold out · add'}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <section className="card p-6">
          <h2 className="mb-3 text-lg font-semibold text-white">Latest sales</h2>
          {recent.length ? (
            <ul className="divide-y divide-line">
              {recent.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="truncate text-white">{o.listing.title}</div>
                    <div className="text-muted">{o.customer.name} · {formatDate(o.createdAt)}</div>
                  </div>
                  <span className="font-semibold text-success">{naira(o.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-muted">No sales yet. Share your store link to get your first customer.</p>
          )}
        </section>
      </div>
    </>
  );
}
