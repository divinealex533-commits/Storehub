import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Orders' };
export const dynamic = 'force-dynamic';

const PAGE = 50;

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const [orders, total, waiting] = await Promise.all([
    prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { store: { select: { name: true } }, listing: { select: { title: true } }, customer: { select: { name: true, email: true } } },
    }),
    prisma.order.count(),
    prisma.checkout.count({ where: { status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <>
      <PageTitle title="Orders" action={<a href="/api/export/orders" className="btn btn-ghost btn-sm">⬇ Download CSV</a>}>Sales across every store ({total.toLocaleString()}). {waiting} customer{waiting === 1 ? ' is' : 's are'} paying right now.</PageTitle>
      <section className="card p-6">
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Store</th><th>Product</th><th>Customer</th><th>Price</th><th>Your commission</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="whitespace-nowrap text-muted">{formatDate(o.createdAt)}</td>
                  <td className="text-soft">{o.store.name}</td>
                  <td className="text-white">{o.listing.title}{o.source === 'api' && <span className="badge ml-2 bg-line text-soft">API</span>}</td>
                  <td><div className="text-soft">{o.customer.name}</div><div className="text-xs text-muted">{o.customer.email}</div></td>
                  <td className="font-semibold text-soft">{naira(o.amount)}</td>
                  <td className="font-semibold text-success">{naira(o.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!orders.length && <p className="py-8 text-center text-muted">No orders yet.</p>}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={`/admin/orders?page=${page - 1}`} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={`/admin/orders?page=${page + 1}`} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
