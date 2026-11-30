import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { getSettings, whatsappLink } from '@/lib/settings';
import { submitCommissionPayment } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import CopyButton from '@/components/CopyButton';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const metadata = { title: 'Commission' };
export const dynamic = 'force-dynamic';

export default async function CommissionPage() {
  const { store } = await requireSeller();
  const [s, banks, sales, history] = await Promise.all([
    getSettings(),
    prisma.bankAccount.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' } }),
    prisma.order.aggregate({ where: { storeId: store.id }, _sum: { amount: true, commission: true } }),
    prisma.commissionPayment.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, amount: true, approvedAmount: true, status: true, reviewNote: true, createdAt: true } }),
  ]);
  const pending = history.find((h) => h.status === 'PENDING');
  const owed = Math.max(0, store.commissionOwed);
  const wa = whatsappLink(s.whatsapp, `Hello admin, I've paid my commission for ${store.name}.`);

  return (
    <>
      <PageTitle title="Commission">
        {s.name} takes {s.commissionPercent}% of every item your customers buy. It’s added up here; pay it by transfer and upload the receipt.
      </PageTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="You owe" value={naira(owed)} tone={owed ? 'warn' : 'success'} hint={owed ? 'Please pay to keep your store in good standing' : 'All paid up'} />
        <StatCard label="Paid so far" value={naira(store.commissionPaid)} />
        <StatCard label="Your total sales" value={naira(sales._sum.amount ?? 0)} hint={`Commission on them: ${naira(sales._sum.commission ?? 0)}`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">1. Transfer to</h2>
          <ul className="mt-4 space-y-3">
            {banks.map((b) => (
              <li key={b.id} className="rounded-xl border border-line2 bg-panel2 p-4">
                <div className="text-sm text-muted">{b.bankName}</div>
                <div className="flex items-center gap-2"><span className="font-mono text-xl font-bold text-white">{b.accountNumber}</span><CopyButton value={b.accountNumber} label="Account number" /></div>
                <div className="text-sm text-soft">{b.accountName}</div>
              </li>
            ))}
          </ul>
          {!banks.length && <p className="mt-3 text-muted">The admin hasn’t added a bank account yet.</p>}
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost mt-4">Message the admin</a>}
        </section>
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">2. Upload your receipt</h2>
          {pending ? (
            <p className="alert-ok">Your payment of {naira(pending.amount)} is waiting for approval.</p>
          ) : (
            <ActionForm action={submitCommissionPayment} submit="Send for approval" pendingText="Uploading…" compress="proof" resetOnOk>
              {banks.length === 1 && <input type="hidden" name="bankAccountId" value={banks[0]!.id} />}
              {banks.length > 1 && (
                <div>
                  <label htmlFor="bankAccountId" className="label">Account you paid into</label>
                  <select id="bankAccountId" name="bankAccountId" className="input">
                    {banks.map((b) => <option key={b.id} value={b.id}>{b.bankName} · {b.accountNumber}</option>)}
                  </select>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label htmlFor="amount" className="label">Amount sent (₦)</label><input id="amount" name="amount" type="number" min={1} step="any" required defaultValue={owed ? owed / 100 : undefined} className="input" /></div>
                <div><label htmlFor="senderName" className="label">Sender name</label><input id="senderName" name="senderName" required className="input" /></div>
              </div>
              <div><label htmlFor="proof" className="label">Receipt screenshot</label><input id="proof" name="proof" type="file" accept="image/*" required className="input py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" /></div>
            </ActionForm>
          )}
        </section>
      </div>
      {history.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Payments</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Sent</th><th>Credited</th><th>Status</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="text-muted">{formatDate(h.createdAt)}</td>
                    <td>{naira(h.amount)}</td>
                    <td className="text-success">{h.approvedAmount ? naira(h.approvedAmount) : '—'}</td>
                    <td>{h.status.toLowerCase()}{h.reviewNote && <span className="ml-2 text-xs text-muted">{h.reviewNote}</span>}</td>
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
