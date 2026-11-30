import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { daysLeft, features, PLANS } from '@/lib/plans';
import { storeHref } from '@/lib/store';
import CopyButton from '@/components/CopyButton';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const dynamic = 'force-dynamic';

export default async function SellerOverview() {
  const { store } = await requireSeller();
  const f = features(store);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [pendingSub, listings, stock, sales30, salesAll, customers, toReview, recent] = await Promise.all([
    prisma.subscription.findFirst({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.listing.count({ where: { storeId: store.id } }),
    prisma.credential.count({ where: { storeId: store.id, status: 'AVAILABLE' } }),
    prisma.order.aggregate({ where: { storeId: store.id, createdAt: { gte: since } }, _sum: { amount: true }, _count: true }),
    prisma.order.aggregate({ where: { storeId: store.id }, _sum: { amount: true }, _count: true }),
    prisma.customer.count({ where: { storeId: store.id } }),
    prisma.checkout.count({ where: { storeId: store.id, status: 'UNDER_REVIEW' } }),
    prisma.order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 6, include: { listing: { select: { title: true } }, customer: { select: { name: true } } } }),
  ]);
  const left = daysLeft(store.activeUntil);
  const link = store.customDomain ? `https://${store.customDomain}` : storeHref(store);

  const steps = [
    { done: f.live, label: 'Subscribe to a plan', href: '/dashboard/subscribe' },
    { done: Boolean(store.accountNumber), label: 'Add the bank account customers pay into', href: '/dashboard/store' },
    { done: listings > 0, label: 'Create your first product', href: '/dashboard/listings' },
    { done: stock > 0, label: 'Add logs to the logs pool', href: '/dashboard/logs' },
  ];

  return (
    <>
      <PageTitle title={`Welcome, ${store.name}`}>Everything about your store in one place.</PageTitle>

      {!f.live && (
        <div className="card border-warn/40 p-5">
          <h2 className="font-semibold text-white">{pendingSub ? 'Your payment is waiting for approval' : store.activeUntil ? 'Your plan has ended' : 'Your store is not open yet'}</h2>
          <p className="mt-1 text-sm text-muted">
            {pendingSub
              ? `You paid for the ${PLANS[pendingSub.plan].name} plan. Your store opens as soon as the admin confirms it.`
              : store.suspended
                ? 'Your store has been suspended by the admin. Contact support.'
                : 'Choose a plan and pay to open your store, dashboard tools and the sellers chat.'}
          </p>
          {!pendingSub && !store.suspended && <Link href="/dashboard/subscribe" className="btn btn-primary mt-4">Choose a plan</Link>}
        </div>
      )}
      {f.live && left <= 5 && (
        <div className="card border-warn/40 p-5">
          <h2 className="font-semibold text-warn">Your plan ends in {left} day{left === 1 ? '' : 's'}</h2>
          <p className="mt-1 text-sm text-muted">Renew now so your store doesn’t close. The new time is added on top.</p>
          <Link href="/dashboard/subscribe" className="btn btn-primary mt-4">Renew</Link>
        </div>
      )}

      {store.commissionOwed > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-soft">You owe <b className="text-warn">{naira(store.commissionOwed)}</b> in site commission on your sales.</p>
          <Link href="/dashboard/commission" className="btn btn-primary btn-sm">Pay commission</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Plan" value={f.live && store.plan ? PLANS[store.plan].name : 'Inactive'} hint={store.activeUntil ? `${f.live ? 'Ends' : 'Ended'} ${formatDate(store.activeUntil)}` : 'No plan yet'} tone={f.live ? 'success' : 'warn'} />
        <StatCard label="Sales (30 days)" value={naira(sales30._sum.amount ?? 0)} hint={`${sales30._count} items · ${naira(salesAll._sum.amount ?? 0)} all time`} />
        <StatCard label="Logs in stock" value={stock.toLocaleString()} hint={`${listings} product${listings === 1 ? '' : 's'}`} tone={stock ? undefined : 'warn'} />
        <StatCard label="Customers" value={customers.toLocaleString()} hint={toReview ? `${toReview} payment${toReview === 1 ? '' : 's'} to confirm` : 'Users pool'} tone={toReview ? 'warn' : undefined} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Your store link</h2>
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-line2 bg-panel2 px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-soft">{link}</span>
            <CopyButton value={link} label="Store link" />
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white" aria-label="Open store">
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
          <p className="mt-2 text-sm text-muted">
            {store.customDomain ? 'Your own domain is connected.' : <>Want your own domain? <Link href="/dashboard/domain" className="font-semibold text-accent-text">Set it up</Link></>}
          </p>
          <h3 className="mt-6 font-semibold text-white">Getting started</h3>
          <ol className="mt-3 space-y-2">
            {steps.map((st) => (
              <li key={st.label}>
                <Link href={st.href} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-panel2">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${st.done ? 'bg-success text-ink' : 'border border-line2 text-muted'}`}>{st.done ? '✓' : ''}</span>
                  <span className={st.done ? 'text-muted line-through' : 'text-soft'}>{st.label}</span>
                </Link>
              </li>
            ))}
          </ol>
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
            <p className="py-6 text-center text-muted">No sales yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
