import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import { getSettings, whatsappLink } from '@/lib/settings';
import { reviewCommissionPayment } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import ProofLink from '@/components/ProofLink';
import StatCard from '@/components/StatCard';

export const metadata = { title: 'Commissions' };
export const dynamic = 'force-dynamic';

export default async function CommissionsPage() {
  const [s, totals, pending, owing] = await Promise.all([
    getSettings(),
    prisma.store.aggregate({ _sum: { commissionOwed: true, commissionPaid: true } }),
    prisma.commissionPayment.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, amount: true, senderName: true, createdAt: true, store: { select: { name: true, commissionOwed: true } } },
    }),
    prisma.store.findMany({
      where: { commissionOwed: { gt: 0 } },
      orderBy: { commissionOwed: 'desc' },
      take: 100,
      select: { id: true, name: true, slug: true, commissionOwed: true, commissionPaid: true, owner: { select: { name: true, phone: true } } },
    }),
  ]);

  return (
    <>
      <PageTitle title="Commissions">
        You earn {s.commissionPercent}% of every item sold in sellers’ stores (change it in Settings). Sellers pay it by transfer; approve their receipts here.
      </PageTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Owed to you" value={naira(Math.max(0, totals._sum.commissionOwed ?? 0))} tone="warn" />
        <StatCard label="Collected" value={naira(totals._sum.commissionPaid ?? 0)} tone="success" />
      </div>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Payments to approve <span className="text-sm font-normal text-muted">({pending.length})</span></h2>
        {pending.length ? (
          <ul className="space-y-3">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-panel2/50 p-4">
                <ProofLink kind="commission" id={p.id} />
                <div className="min-w-[200px] flex-1 text-sm">
                  <div className="font-display text-xl font-bold text-white">{naira(p.amount)}</div>
                  <div className="text-soft">{p.store.name} · owes {naira(p.store.commissionOwed)}</div>
                  <div className="text-muted">Sender: {p.senderName} · {formatDate(p.createdAt)}</div>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-64">
                  <ActionForm action={reviewCommissionPayment} submit="Approve" pendingText="…" className="space-y-2" buttonClass="btn btn-primary btn-sm w-full">
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="label mb-0 text-xs" htmlFor={`a-${p.id}`}>Amount received (₦)</label>
                    <input id={`a-${p.id}`} name="amount" type="number" step="any" min={1} defaultValue={p.amount / 100} className="input py-2 text-sm" />
                  </ActionForm>
                  <details>
                    <summary className="cursor-pointer text-sm text-danger">Reject</summary>
                    <ActionForm action={reviewCommissionPayment} submit="Reject" pendingText="…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm w-full">
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <input name="note" placeholder="Reason" className="input py-2 text-sm" />
                    </ActionForm>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">Nothing waiting.</p>
        )}
      </section>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Stores that owe you</h2>
        {owing.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Store</th><th>Seller</th><th>Owes</th><th>Paid so far</th><th><span className="sr-only">Contact</span></th></tr></thead>
              <tbody>
                {owing.map((o) => {
                  const wa = whatsappLink(o.owner.phone, `Hello ${o.owner.name}, your ${s.name} commission balance is ${naira(o.commissionOwed)}. Please pay from Dashboard → Commission.`);
                  return (
                    <tr key={o.id}>
                      <td className="text-white">{o.name}</td>
                      <td className="text-soft">{o.owner.name}</td>
                      <td className="font-semibold text-warn">{naira(o.commissionOwed)}</td>
                      <td className="text-muted">{naira(o.commissionPaid)}</td>
                      <td>{wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">Remind</a>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">Nobody owes you right now.</p>
        )}
      </section>
    </>
  );
}
