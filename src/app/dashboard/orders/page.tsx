import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import Help from '@/components/Help';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Orders' };
export const dynamic = 'force-dynamic';

const PAGE = 50;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const sp = await searchParams;
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.live) return <><PageTitle title="Orders" /><Locked live={false} /></>;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim();
  const where = {
    storeId: store.id,
    ...(q ? { OR: [{ customer: { name: { contains: q, mode: 'insensitive' as const } } }, { customer: { email: { contains: q, mode: 'insensitive' as const } } }, { listing: { title: { contains: q, mode: 'insensitive' as const } } }] } : {}),
  };
  const [s, orders, total, sums, waiting] = await Promise.all([
    getSettings(),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { listing: { select: { title: true } }, customer: { select: { name: true, email: true } }, credential: { select: { login: true } } },
    }),
    prisma.order.count({ where }),
    prisma.order.aggregate({ where: { storeId: store.id }, _sum: { amount: true, sellerAmount: true, commission: true } }),
    prisma.checkout.count({ where: { storeId: store.id, status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: number) => `/dashboard/orders?page=${p}${q ? `&q=${encodeURIComponent(q)}` : ''}`;

  return (
    <>
      <PageTitle title="Orders" action={<a href="/api/export/orders" className="btn btn-ghost btn-sm">⬇ Download CSV</a>}>
        Every item you’ve sold. Payments and delivery are automatic.
      </PageTitle>
      <Help
        steps={[
          'A customer picks a product and pays with Flutterwave, Paystack or their wallet.',
          'Their logs are delivered instantly in their account. You don’t need to do anything.',
          `You earn the price minus the site’s ${s.commissionPercent}% commission. It goes straight into your balance.`,
          <>Withdraw your balance any time from <Link href="/dashboard/earnings" className="font-semibold text-accent-text">Earnings & withdrawals</Link>.</>,
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><div className="text-sm text-muted">Total sales</div><div className="font-display text-2xl font-bold text-white">{naira(sums._sum.amount ?? 0)}</div></div>
        <div className="card p-4"><div className="text-sm text-muted">You earned</div><div className="font-display text-2xl font-bold text-success">{naira(sums._sum.sellerAmount ?? 0)}</div></div>
        <div className="card p-4"><div className="text-sm text-muted">Customers paying right now</div><div className="font-display text-2xl font-bold text-warn">{waiting}</div></div>
      </div>
      <section className="card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Sales <span className="text-sm font-normal text-muted">({total.toLocaleString()})</span></h2>
          <form role="search" className="w-full sm:w-64">
            <label htmlFor="q" className="sr-only">Search orders</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search customer or product…" className="input py-2.5" />
          </form>
        </div>
        {orders.length ? (
          <div className="table-wrap">
            <table className="data-table min-w-[820px]">
              <thead><tr><th>Date</th><th>Product</th><th>Customer</th><th>Login sold</th><th>Price</th><th>You earn</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap text-muted">{formatDate(o.createdAt)}</td>
                    <td className="text-white">{o.listing.title}{o.source === 'api' && <span className="badge ml-2 bg-line text-soft">API</span>}</td>
                    <td><div className="text-soft">{o.customer.name}</div><div className="text-xs text-muted">{o.customer.email}</div></td>
                    <td className="break-all font-mono text-soft">{o.credential.login}</td>
                    <td className="text-soft">{naira(o.amount)}</td>
                    <td className="font-semibold text-success">{naira(o.sellerAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">{q ? 'No orders match.' : 'No sales yet. Share your store link to get your first order.'}</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={link(page - 1)} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={link(page + 1)} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
