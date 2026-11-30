import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import { PLANS } from '@/lib/plans';
import { reviewSubscription } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import ProofLink from '@/components/ProofLink';

export const metadata = { title: 'Subscriptions' };
export const dynamic = 'force-dynamic';

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const history = tab === 'history';
  const subs = await prisma.subscription.findMany({
    where: history ? { status: { not: 'PENDING' } } : { status: 'PENDING' },
    orderBy: history ? { reviewedAt: 'desc' } : { createdAt: 'asc' },
    take: history ? 100 : 200,
    select: {
      id: true, plan: true, amount: true, days: true, senderName: true, method: true, status: true, reviewNote: true, createdAt: true, reviewedAt: true, periodEnd: true,
      bankAccount: { select: { bankName: true, accountNumber: true } },
      store: { select: { name: true, slug: true, activeUntil: true, owner: { select: { name: true, email: true, phone: true } } } },
    },
  });
  const pill = (on: boolean) => `rounded-full border px-3.5 py-2 text-sm font-medium ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;

  return (
    <>
      <PageTitle title="Subscriptions">Seller plan payments. Check your bank, then approve to open (or extend) their store.</PageTitle>
      <div className="flex gap-2">
        <Link href="/admin/subscriptions" className={pill(!history)}>Waiting</Link>
        <Link href="/admin/subscriptions?tab=history" className={pill(history)}>History</Link>
      </div>
      <section className="card p-6">
        {subs.length ? (
          <ul className="space-y-3">
            {subs.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-panel2/50 p-4">
                {s.method === 'transfer' ? <ProofLink kind="subscription" id={s.id} /> : <span className="badge bg-[#0F3B2C] text-success">Paid online</span>}
                <div className="min-w-[220px] flex-1 text-sm">
                  <div className="font-semibold text-white">{s.store.name} <span className="font-normal text-muted">/s/{s.store.slug}</span></div>
                  <div className="font-display text-xl font-bold text-white">{naira(s.amount)} <span className="text-sm font-medium text-muted">· {PLANS[s.plan].name} ({s.days} days)</span></div>
                  <div className="text-muted">{s.store.owner.name} · {s.store.owner.email} · {s.store.owner.phone}</div>
                  <div className="text-muted">Sender: {s.senderName}{s.bankAccount ? ` → ${s.bankAccount.bankName} ${s.bankAccount.accountNumber}` : ''} · {formatDate(s.createdAt)}</div>
                  {s.store.activeUntil && s.store.activeUntil > new Date() && <div className="text-soft">Currently active until {formatDate(s.store.activeUntil)} (new time is added on top)</div>}
                  {history && (
                    <div className="mt-1">
                      <span className={`badge ${s.status === 'APPROVED' ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>{s.status.toLowerCase()}</span>
                      {s.periodEnd && <span className="ml-2 text-muted">until {formatDate(s.periodEnd)}</span>}
                      {s.reviewNote && <span className="ml-2 text-muted">“{s.reviewNote}”</span>}
                    </div>
                  )}
                </div>
                {!history && (
                  <div className="flex w-full flex-col gap-2 sm:w-64">
                    <ActionForm action={reviewSubscription} submit="Approve" pendingText="Approving…" className="space-y-2" buttonClass="btn btn-primary btn-sm w-full">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="decision" value="approve" />
                    </ActionForm>
                    <details>
                      <summary className="cursor-pointer text-sm text-danger">Reject</summary>
                      <ActionForm action={reviewSubscription} submit="Reject" pendingText="…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm w-full">
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="decision" value="reject" />
                        <input name="note" placeholder="Reason (seller sees this)" className="input py-2 text-sm" />
                      </ActionForm>
                    </details>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-muted">{history ? 'No history yet.' : 'Nothing waiting.'}</p>
        )}
      </section>
    </>
  );
}
