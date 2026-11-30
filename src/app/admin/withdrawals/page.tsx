import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import { reviewWithdrawal } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import CopyButton from '@/components/CopyButton';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Withdrawals' };
export const dynamic = 'force-dynamic';

export default async function WithdrawalsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const history = (await searchParams).tab === 'history';
  const list = await prisma.withdrawal.findMany({
    where: history ? { status: { not: 'PENDING' } } : { status: 'PENDING' },
    orderBy: history ? { reviewedAt: 'desc' } : { createdAt: 'asc' },
    take: 200,
    include: { store: { select: { name: true, balance: true, earnedTotal: true, reportBlocked: true, owner: { select: { name: true, phone: true } } } } },
  });
  const pill = (on: boolean) => `rounded-full border px-3.5 py-2 text-sm font-medium ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;

  return (
    <>
      <PageTitle title="Withdrawals">Sellers asking to be paid their earnings.</PageTitle>
      <Help steps={['Send the money to the seller’s bank account from your bank or gateway dashboard.', 'Then click “Mark as paid”.', 'Reject only if something is wrong: the money goes back to the seller’s balance.']} />
      <div className="flex gap-2">
        <Link href="/admin/withdrawals" className={pill(!history)}>Waiting</Link>
        <Link href="/admin/withdrawals?tab=history" className={pill(history)}>History</Link>
      </div>
      <section className="space-y-3">
        {list.map((w) => (
          <div key={w.id} className="card flex flex-wrap items-start gap-4 p-5">
            <div className="min-w-[220px] flex-1 text-sm">
              <div className="font-display text-2xl font-bold text-white">{naira(w.amount)}</div>
              <div className="text-soft">{w.store.name} · {w.store.owner.name} · {w.store.owner.phone}</div>
              <div className="mt-2 rounded-xl border border-line2 bg-panel2 p-3">
                <div className="text-muted">{w.bankName}</div>
                <div className="flex items-center gap-2"><span className="font-mono text-lg text-white">{w.accountNumber}</span><CopyButton value={w.accountNumber} label="Account number" /></div>
                <div className="text-soft">{w.accountName}</div>
              </div>
              <div className="mt-1 text-xs text-muted">Asked {formatDate(w.createdAt)} · still in balance {naira(w.store.balance)} · earned all time {naira(w.store.earnedTotal)}{w.store.reportBlocked ? ' · ⚠ store paused by reports' : ''}</div>
              {history && <div className="mt-1"><span className={`badge ${w.status === 'PAID' ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>{w.status.toLowerCase()}</span> {w.note && <span className="text-muted">{w.note}</span>}</div>}
            </div>
            {!history && (
              <div className="flex w-full flex-col gap-2 sm:w-64">
                <ActionForm action={reviewWithdrawal} submit="Mark as paid" pendingText="…" className="space-y-2" buttonClass="btn btn-primary btn-sm w-full">
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="decision" value="paid" />
                  <input name="note" placeholder="Note (optional, e.g. transfer ref)" className="input py-2 text-sm" />
                </ActionForm>
                <details>
                  <summary className="cursor-pointer text-sm text-danger">Reject</summary>
                  <ActionForm action={reviewWithdrawal} submit="Reject" pendingText="…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm w-full">
                    <input type="hidden" name="id" value={w.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <input name="note" placeholder="Reason (seller sees this)" className="input py-2 text-sm" />
                  </ActionForm>
                </details>
              </div>
            )}
          </div>
        ))}
        {!list.length && <p className="card p-10 text-center text-muted">{history ? 'No history yet.' : 'No withdrawals waiting.'}</p>}
      </section>
    </>
  );
}
