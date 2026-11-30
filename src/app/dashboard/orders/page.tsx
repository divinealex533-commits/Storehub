import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { releaseExpiredCheckouts } from '@/lib/purchase';
import { reviewCheckout } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import ProofLink from '@/components/ProofLink';

export const metadata = { title: 'Orders' };
export const dynamic = 'force-dynamic';

const PAGE = 50;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.live) return <><PageTitle title="Orders" /><Locked live={false} /></>;
  await releaseExpiredCheckouts(store.id);
  const page = Math.max(1, Number(sp.page) || 1);

  const [toReview, waiting, orders, total] = await Promise.all([
    prisma.checkout.findMany({
      where: { storeId: store.id, status: 'UNDER_REVIEW' },
      orderBy: { paidAt: 'asc' },
      select: { id: true, reference: true, quantity: true, amount: true, senderName: true, paidAt: true, listing: { select: { title: true } }, customer: { select: { name: true, email: true } } },
    }),
    prisma.checkout.count({ where: { storeId: store.id, status: 'AWAITING_PAYMENT' } }),
    prisma.order.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { listing: { select: { title: true } }, customer: { select: { name: true, email: true } }, credential: { select: { login: true } } },
    }),
    prisma.order.count({ where: { storeId: store.id } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <>
      <PageTitle title="Orders">
        {f.wallet
          ? 'Customers pay from their wallet, so orders are delivered instantly. Wallet top-ups are confirmed under Wallet top-ups.'
          : 'Customers pay by transfer to your bank account and upload a receipt. Check your bank, then confirm to deliver their logs.'}
      </PageTitle>

      {(!f.wallet || toReview.length > 0) && (
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Payments to confirm <span className="text-sm font-normal text-muted">({toReview.length})</span></h2>
          {waiting > 0 && <p className="mt-1 text-sm text-muted">{waiting} more checkout{waiting === 1 ? ' is' : 's are'} waiting for the customer to pay (logs held for 45 minutes).</p>}
          {!store.accountNumber && (
            <p className="alert-error mt-3">Add your bank account in <Link href="/dashboard/store" className="underline">Store settings</Link> so customers know where to pay.</p>
          )}
          {toReview.length ? (
            <ul className="mt-4 space-y-3">
              {toReview.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-panel2/50 p-4">
                  <ProofLink kind="checkout" id={c.id} />
                  <div className="min-w-[200px] flex-1 text-sm">
                    <div className="font-semibold text-white">{c.quantity} × {c.listing.title}</div>
                    <div className="font-display text-xl font-bold text-white">{naira(c.amount)}</div>
                    <div className="text-muted">{c.customer.name} ({c.customer.email})</div>
                    <div className="text-muted">Sender: {c.senderName} · Ref <span className="font-mono">{c.reference}</span>{c.paidAt ? ` · ${formatDate(c.paidAt)}` : ''}</div>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-64">
                    <ActionForm action={reviewCheckout} submit="Confirm payment" pendingText="Confirming…" className="space-y-2" buttonClass="btn btn-primary btn-sm w-full">
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="decision" value="approve" />
                    </ActionForm>
                    <details>
                      <summary className="cursor-pointer text-sm text-danger">Reject</summary>
                      <ActionForm action={reviewCheckout} submit="Reject payment" pendingText="…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm w-full">
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="decision" value="reject" />
                        <input name="reason" placeholder="Reason (customer sees this)" className="input py-2 text-sm" />
                      </ActionForm>
                    </details>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-muted">Nothing to confirm right now.</p>
          )}
        </section>
      )}

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Sales <span className="text-sm font-normal text-muted">({total.toLocaleString()})</span></h2>
        {orders.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Product</th><th>Customer</th><th>Login sold</th><th>Price</th><th>Site commission</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap text-muted">{formatDate(o.createdAt)}</td>
                    <td className="text-white">{o.listing.title}{o.source === 'api' && <span className="badge ml-2 bg-line text-soft">API</span>}</td>
                    <td><div className="text-soft">{o.customer.name}</div><div className="text-xs text-muted">{o.customer.email}</div></td>
                    <td className="break-all font-mono text-soft">{o.credential.login}</td>
                    <td className="font-semibold text-success">{naira(o.amount)}</td>
                    <td className="text-muted">{naira(o.commission)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">No sales yet.</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={`/dashboard/orders?page=${page - 1}`} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={`/dashboard/orders?page=${page + 1}`} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
