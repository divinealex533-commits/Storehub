import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { reviewDeposit } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import ProofLink from '@/components/ProofLink';

export const metadata = { title: 'Wallet top-ups' };
export const dynamic = 'force-dynamic';

export default async function DepositsPage() {
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.wallet) return <><PageTitle title="Wallet top-ups" /><Locked live={f.live} need="3 Months" /></>;
  const [pending, recent] = await Promise.all([
    prisma.deposit.findMany({
      where: { storeId: store.id, status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, amount: true, senderName: true, createdAt: true, customer: { select: { name: true, email: true } } },
    }),
    prisma.deposit.findMany({
      where: { storeId: store.id, status: { not: 'PENDING' } },
      orderBy: { reviewedAt: 'desc' },
      take: 30,
      select: { id: true, amount: true, approvedAmount: true, status: true, reviewedAt: true, customer: { select: { name: true } } },
    }),
  ]);

  return (
    <>
      <PageTitle title="Wallet top-ups">Customers transfer to your bank account and upload a receipt. Check your bank, then credit their wallet.</PageTitle>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Waiting <span className="text-sm font-normal text-muted">({pending.length})</span></h2>
        {pending.length ? (
          <ul className="space-y-3">
            {pending.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-panel2/50 p-4">
                <ProofLink kind="deposit" id={d.id} />
                <div className="min-w-[200px] flex-1 text-sm">
                  <div className="font-display text-xl font-bold text-white">{naira(d.amount)}</div>
                  <div className="text-soft">{d.customer.name} ({d.customer.email})</div>
                  <div className="text-muted">Sender: {d.senderName} · {formatDate(d.createdAt)}</div>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-64">
                  <ActionForm action={reviewDeposit} submit="Credit wallet" pendingText="…" className="space-y-2" buttonClass="btn btn-primary btn-sm w-full">
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="label mb-0 text-xs" htmlFor={`amt-${d.id}`}>Amount received (₦)</label>
                    <input id={`amt-${d.id}`} name="amount" type="number" step="any" min={1} defaultValue={d.amount / 100} className="input py-2 text-sm" />
                  </ActionForm>
                  <details>
                    <summary className="cursor-pointer text-sm text-danger">Reject</summary>
                    <ActionForm action={reviewDeposit} submit="Reject" pendingText="…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm w-full">
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <input name="note" placeholder="Reason" className="input py-2 text-sm" />
                    </ActionForm>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No top-ups waiting.</p>
        )}
      </section>
      {recent.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Recently handled</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Customer</th><th>Claimed</th><th>Credited</th><th>Status</th></tr></thead>
              <tbody>
                {recent.map((d) => (
                  <tr key={d.id}>
                    <td className="text-muted">{d.reviewedAt ? formatDate(d.reviewedAt) : '—'}</td>
                    <td className="text-white">{d.customer.name}</td>
                    <td>{naira(d.amount)}</td>
                    <td className="text-success">{d.approvedAmount ? naira(d.approvedAmount) : '—'}</td>
                    <td><span className={`badge ${d.status === 'APPROVED' ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>{d.status.toLowerCase()}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
