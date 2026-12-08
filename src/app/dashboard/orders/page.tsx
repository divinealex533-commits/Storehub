import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira, startOfLagosDay } from '@/lib/format';
import { features } from '@/lib/plans';
import { daily } from '@/lib/series';
import { getSettings } from '@/lib/settings';
import BarChart from '@/components/BarChart';
import Help from '@/components/Help';
import ListingThumb from '@/components/ListingThumb';
import Locked from '@/components/Locked';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import Kpi from '@/components/ui/Kpi';

export const metadata = { title: 'Orders' };
export const dynamic = 'force-dynamic';

const PAGE = 40;
const RANGES = { today: 'Today', '7d': '7 days', '30d': '30 days', all: 'All time' } as const;
type Range = keyof typeof RANGES;

function rangeStart(r: Range) {
  if (r === 'today') return startOfLagosDay();
  if (r === '7d') return new Date(startOfLagosDay().getTime() - 6 * 86_400_000);
  if (r === '30d') return new Date(startOfLagosDay().getTime() - 29 * 86_400_000);
  return null;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string; range?: string; source?: string }> }) {
  const sp = await searchParams;
  const { store } = await requireSeller();
  if (!features(store).live) return <Locked live={false} />;
  const range: Range = sp.range && sp.range in RANGES ? (sp.range as Range) : '30d';
  const source = sp.source === 'web' || sp.source === 'api' ? sp.source : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim();
  const since = rangeStart(range);
  const where = {
    storeId: store.id,
    ...(since ? { createdAt: { gte: since } } : {}),
    ...(source ? { source } : {}),
    ...(q ? { OR: [{ customer: { name: { contains: q, mode: 'insensitive' as const } } }, { customer: { email: { contains: q, mode: 'insensitive' as const } } }, { listing: { title: { contains: q, mode: 'insensitive' as const } } }, { credential: { login: { contains: q, mode: 'insensitive' as const } } }] } : {}),
  };
  const [s, orders, total, sums, buyers, waiting, chartRows] = await Promise.all([
    getSettings(),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { listing: { select: { id: true, title: true, platform: true, imageAt: true } }, customer: { select: { name: true, email: true } }, credential: { select: { login: true } }, problem: { select: { status: true } } },
    }),
    prisma.order.count({ where }),
    prisma.order.aggregate({ where, _sum: { amount: true, sellerAmount: true, commission: true } }),
    prisma.order.groupBy({ by: ['customerId'], where }),
    prisma.checkout.count({ where: { storeId: store.id, status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } } }),
    prisma.order.findMany({ where: { storeId: store.id, createdAt: { gte: new Date(startOfLagosDay().getTime() - 13 * 86_400_000) } }, select: { amount: true, createdAt: true } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ range, source, q, ...over })) if (v) p.set(k, v);
    const str = p.toString();
    return `/dashboard/orders${str ? `?${str}` : ''}`;
  };
  const pill = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;
  const avg = total ? Math.round((sums._sum.amount ?? 0) / Math.max(1, buyers.length)) : 0;

  // Group the page's rows into days for a cleaner timeline
  const groups = new Map<string, typeof orders>();
  for (const o of orders) {
    const d = o.createdAt.toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short' });
    groups.set(d, [...(groups.get(d) ?? []), o]);
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Orders</h1>
          <p className="mt-1 text-muted">Every item you’ve sold. Payment and delivery are automatic.</p>
        </div>
        <div className="flex items-center gap-2">
          {waiting > 0 && <span className="badge bg-[#3D2E0A] text-warn"><span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse-dot rounded-full bg-warn" />{waiting} paying now</span>}
          <a href="/api/export/orders" className="btn btn-ghost btn-sm">⬇ CSV</a>
        </div>
      </div>
      <Help steps={['Customers pay with Flutterwave, Paystack or their wallet.', 'Their logs are delivered instantly. You don’t need to do anything.', `You earn the price minus the ${s.commissionPercent}% commission, straight into your balance.`]} />

      <div className="fade-x flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(RANGES) as Range[]).map((r) => <Link key={r} href={qs({ range: r, page: undefined })} className={pill(range === r)}>{RANGES[r]}</Link>)}
        <span className="mx-1 w-px shrink-0 bg-line" />
        <Link href={qs({ source: undefined, page: undefined })} className={pill(!source)}>All sources</Link>
        <Link href={qs({ source: 'web', page: undefined })} className={pill(source === 'web')}>Store</Link>
        <Link href={qs({ source: 'api', page: undefined })} className={pill(source === 'api')}>API</Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="💵" label={`Sales · ${RANGES[range]}`} value={naira(sums._sum.amount ?? 0)} />
        <Kpi icon="💰" label="You earned" value={<span className="text-success">{naira(sums._sum.sellerAmount ?? 0)}</span>} hint={`after ${naira(sums._sum.commission ?? 0)} commission`} />
        <Kpi icon="🧾" label="Items sold" value={total.toLocaleString()} hint={`${buyers.length} buyer${buyers.length === 1 ? '' : 's'}`} />
        <Kpi icon="🛒" label="Average per buyer" value={naira(avg)} />
      </div>

      <section className="card p-6">
        <div className="mb-5 flex items-baseline justify-between"><h2 className="font-semibold text-white">Last 14 days</h2><span className="text-sm text-muted">sales per day</span></div>
        <BarChart data={daily(chartRows, 14, (o) => o.createdAt, (o) => o.amount)} format={naira} label="Sales per day, last 14 days" height={120} />
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <h2 className="font-semibold text-white">{total.toLocaleString()} order{total === 1 ? '' : 's'}</h2>
          <form role="search" className="w-full sm:w-72">
            <input type="hidden" name="range" value={range} />
            {source && <input type="hidden" name="source" value={source} />}
            <label htmlFor="q" className="sr-only">Search orders</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search customer, product or login…" className="input py-2.5" />
          </form>
        </div>
        {orders.length ? (
          <div>
            {[...groups.entries()].map(([day, rows]) => (
              <div key={day}>
                <div className="sticky top-16 z-10 flex justify-between bg-panel2/95 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted backdrop-blur">
                  <span>{day}</span>
                  <span>{naira(rows.reduce((a, o) => a + o.amount, 0))}</span>
                </div>
                <ul className="divide-y divide-line">
                  {rows.map((o) => (
                    <li key={o.id} className="grid grid-cols-[40px_1fr_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[40px_1.4fr_1fr_1fr_auto]">
                      <div className="h-10 w-10 overflow-hidden rounded-lg"><ListingThumb id={o.listing.id} imageAt={o.listing.imageAt} platform={o.listing.platform} className="text-sm" /></div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-white">{o.listing.title}</div>
                        <div className="text-xs text-muted">
                          {formatDate(o.createdAt)} {o.source === 'api' && <span className="badge ml-1 bg-[#10294A] px-1.5 py-0 text-[#7DB8FF]">API</span>}
                          {o.problem && (
                            <Link href="/dashboard/problems" className={`badge ml-1 px-1.5 py-0 ${o.problem.status === 'REFUNDED' ? 'bg-line text-soft' : o.problem.status === 'REPLACED' ? 'bg-[#0F3B2C] text-success' : o.problem.status === 'CLOSED' ? 'bg-line text-muted' : 'bg-[#3A1520] text-danger'}`}>
                              {o.problem.status === 'REFUNDED' ? 'Refunded' : o.problem.status === 'REPLACED' ? 'Replaced' : o.problem.status === 'CLOSED' ? 'Report closed' : 'Reported ⚠'}
                            </Link>
                          )}
                        </div>
                      </div>
                      <div className="hidden min-w-0 items-center gap-2 sm:flex">
                        <Avatar name={o.customer.name} size={26} />
                        <div className="min-w-0"><div className="truncate text-sm text-soft">{o.customer.name}</div><div className="truncate text-xs text-muted">{o.customer.email.endsWith('.invalid') ? 'Marketplace API' : o.customer.email}</div></div>
                      </div>
                      <div className="hidden truncate font-mono text-xs text-muted sm:block">{o.credential.login}</div>
                      <div className="text-right">
                        <div className={`text-sm font-semibold ${o.problem?.status === 'REFUNDED' ? 'text-muted line-through' : 'text-success'}`}>+{naira(o.sellerAmount)}</div>
                        <div className="text-xs text-muted">{naira(o.amount)}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon="🧾" title={q ? 'No orders match' : 'No orders in this period'} text={q ? 'Try another search.' : 'Share your store link to get customers.'} />
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-between border-t border-line p-4 text-sm">
            {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn btn-ghost btn-sm">← Newer</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={qs({ page: String(page + 1) })} className="btn btn-ghost btn-sm">Older →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
