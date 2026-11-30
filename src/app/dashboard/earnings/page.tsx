import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { requestWithdrawal } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';

export const metadata = { title: 'Earnings & withdrawals' };
export const dynamic = 'force-dynamic';

const STATUS = {
  PENDING: ['Waiting for the admin', 'bg-[#3D2E0A] text-warn'],
  PAID: ['Paid', 'bg-[#0F3B2C] text-success'],
  REJECTED: ['Rejected (returned to balance)', 'bg-[#3A1520] text-danger'],
} as const;

export default async function EarningsPage() {
  const { store } = await requireSeller();
  const [s, history, paidOut] = await Promise.all([
    getSettings(),
    prisma.withdrawal.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.withdrawal.aggregate({ where: { storeId: store.id, status: 'PAID' }, _sum: { amount: true } }),
  ]);
  const pending = history.find((w) => w.status === 'PENDING');
  const hasBank = Boolean(store.bankName && store.accountNumber && store.accountName);

  return (
    <>
      <PageTitle title="Earnings & withdrawals">Your money from sales, and getting it paid to your bank.</PageTitle>
      <Help
        steps={[
          `Each sale adds the price minus ${s.name}’s ${s.commissionPercent}% commission to your balance.`,
          'Ask for a withdrawal below. The amount is set aside straight away.',
          'The admin sends it to your bank and marks it paid. If it’s rejected, the money comes back to your balance.',
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Available to withdraw" value={naira(store.balance)} tone="success" />
        <StatCard label="Waiting to be paid" value={naira(pending?.amount ?? 0)} tone={pending ? 'warn' : undefined} />
        <StatCard label="Paid to your bank" value={naira(paidOut._sum.amount ?? 0)} />
        <StatCard label="All-time earnings" value={naira(store.earnedTotal)} hint={`Site commission so far: ${naira(store.commissionTotal)}`} />
      </div>

      <section className="card p-6">
        <h2 className="mb-1 text-lg font-semibold text-white">Withdraw</h2>
        {!hasBank ? (
          <p className="text-muted">First add your bank account in <Link href="/dashboard/store" className="font-semibold text-accent-text">Store settings</Link>.</p>
        ) : pending ? (
          <p className="alert-ok mt-3">Your withdrawal of {naira(pending.amount)} is waiting for the admin. You can ask for another once it’s handled.</p>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">Paid into {store.bankName} · {store.accountNumber} · {store.accountName}. Minimum ₦{s.minWithdrawal.toLocaleString()}.</p>
            <ActionForm action={requestWithdrawal} submit="Request withdrawal" pendingText="Sending…" className="flex flex-wrap items-end gap-3" resetOnOk>
              <div>
                <label htmlFor="amount" className="label">Amount (₦)</label>
                <input id="amount" name="amount" type="number" min={s.minWithdrawal} max={store.balance / 100} step="any" required defaultValue={store.balance >= s.minWithdrawal * 100 ? Math.floor(store.balance / 100) : undefined} className="input w-48" />
              </div>
            </ActionForm>
          </>
        )}
      </section>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">History</h2>
        {history.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Amount</th><th>To</th><th>Status</th></tr></thead>
              <tbody>
                {history.map((w) => (
                  <tr key={w.id}>
                    <td className="text-muted">{formatDate(w.createdAt)}</td>
                    <td className="font-semibold text-white">{naira(w.amount)}</td>
                    <td className="text-soft">{w.bankName} · {w.accountNumber}</td>
                    <td><span className={`badge ${STATUS[w.status][1]}`}>{STATUS[w.status][0]}</span>{w.note && <div className="mt-1 text-xs text-muted">{w.note}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">No withdrawals yet.</p>
        )}
      </section>
    </>
  );
}
