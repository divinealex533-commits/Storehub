import type { PaymentStatus, Prisma } from '@prisma/client';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import { PROVIDER_NAME } from '@/lib/payments';
import { recoverAllPending, recoverOnePayment } from '@/app/actions/recovery';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Payment recovery' };
export const dynamic = 'force-dynamic';

const STATUS: Record<PaymentStatus, [string, string]> = {
  PENDING: ['Not finished', 'bg-[#3D2E0A] text-warn'],
  FAILED: ['Closed / failed', 'bg-[#3A1520] text-danger'],
  SUCCESS: ['Credited', 'bg-[#0F3B2C] text-success'],
};
const PURPOSE: Record<string, string> = {
  CHECKOUT: 'Product order',
  TOPUP: 'Wallet top-up',
  RESELLER_TOPUP: 'API wallet top-up',
  SUBSCRIPTION: 'Seller plan',
  REPORT_FEE: 'Report fee',
};

export default async function PaymentRecoveryPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = (['PENDING', 'FAILED', 'SUCCESS'] as const).find((s) => s === sp.status);
  const q = sp.q?.trim().slice(0, 100);
  const where: Prisma.PaymentWhereInput = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ reference: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { providerRef: q }] } : {}),
  };
  const week = new Date(Date.now() - 7 * 86_400_000);
  const [payments, unfinished, today] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { store: { select: { name: true } }, customer: { select: { name: true } }, user: { select: { name: true } } },
    }),
    prisma.payment.aggregate({ where: { status: { in: ['PENDING', 'FAILED'] }, createdAt: { gt: week } }, _count: true, _sum: { amount: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', paidAt: { gt: new Date(Date.now() - 86_400_000) } }, _count: true, _sum: { amount: true } }),
  ]);
  const tab = (key: string | undefined, label: string) => (
    <Link
      key={label}
      href={`/admin/payments${key ? `?status=${key}` : ''}`}
      className={`rounded-full border px-3.5 py-1.5 text-sm ${status === key ? 'border-transparent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <PageTitle title="Payment recovery">A customer paid but wasn’t credited? Check it with Paystack or Flutterwave and credit it here.</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <div className="text-sm text-muted">Unfinished payments (last 7 days)</div>
          <div className="mt-1 font-display text-2xl font-bold text-white">{unfinished._count}</div>
          <div className="mt-1 text-xs text-muted">{naira(unfinished._sum.amount ?? 0)}: most are people who closed the payment page</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Credited in the last 24 hours</div>
          <div className="mt-1 font-display text-2xl font-bold text-success">{naira(today._sum.amount ?? 0)}</div>
          <div className="mt-1 text-xs text-muted">{today._count} payments</div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="card space-y-4 p-6">
          <h2 className="text-lg font-semibold text-white">Recover a payment</h2>
          <p className="text-sm text-muted">
            Type the customer’s <b className="text-white">email</b>, or paste the reference from their Paystack/Flutterwave receipt (it starts with <b className="text-white">SHP-</b>) or the transaction ID.
          </p>
          <ActionForm action={recoverOnePayment} submit="Check & recover" pendingText="Checking with the gateway…" resetOnOk className="space-y-3">
            <label htmlFor="ref" className="sr-only">Customer email, payment reference or transaction ID</label>
            <input id="ref" name="ref" required placeholder="customer@gmail.com or SHP-M1X2Y3-ABCD1234" className="input" />
          </ActionForm>
        </div>
        <div className="card space-y-4 p-6">
          <h2 className="text-lg font-semibold text-white">Check everything</h2>
          <p className="text-sm text-muted">Re-checks the latest unfinished payments from the last 7 days and credits any that were actually paid.</p>
          <ActionForm action={recoverAllPending} submit="Check all unfinished" pendingText="Checking…" className="space-y-2" buttonClass="btn btn-ghost">
            <span className="hidden" />
          </ActionForm>
        </div>
      </section>

      <Help
        steps={[
          'The site always asks Paystack/Flutterwave directly. Only payments they confirm as paid in full are credited, so a fake receipt can’t be used.',
          'Each payment is credited once. Checking it again does nothing.',
          'What “credited” means depends on the payment: wallet top-ups go to the customer’s wallet, orders deliver the logs (or refund the wallet if sold out), seller plans are activated.',
          'If the gateway says “abandoned” or “failed”, the customer didn’t finish paying. Ask them for their bank debit alert and check your Paystack/Flutterwave dashboard.',
        ]}
      />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {tab(undefined, 'All')}
          {tab('PENDING', 'Not finished')}
          {tab('FAILED', 'Closed / failed')}
          {tab('SUCCESS', 'Credited')}
          <form className="ml-auto flex gap-2">
            {status && <input type="hidden" name="status" value={status} />}
            <label htmlFor="pq" className="sr-only">Search payments</label>
            <input id="pq" name="q" defaultValue={q} placeholder="Email or reference…" className="input w-56 py-2 text-sm" />
            <button className="btn btn-ghost btn-sm">Search</button>
          </form>
        </div>
        <div className="table-wrap">
          <table className="data-table min-w-[900px]">
            <thead>
              <tr><th>Date</th><th>Who</th><th>For</th><th>Amount</th><th>Via</th><th>Reference</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap text-soft">{formatDate(p.createdAt)}</td>
                  <td>
                    <div className="text-white">{p.customer?.name ?? p.user?.name ?? '—'}</div>
                    <div className="text-xs text-muted">{p.email}</div>
                  </td>
                  <td className="text-soft">{PURPOSE[p.purpose] ?? p.purpose}{p.store ? <div className="text-xs text-muted">{p.store.name}</div> : null}</td>
                  <td className="font-semibold text-white">{naira(p.amount)}</td>
                  <td className="text-soft">{PROVIDER_NAME[p.provider]}</td>
                  <td className="font-mono text-xs text-soft">{p.reference}</td>
                  <td><span className={`badge ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span></td>
                  <td>
                    {p.status !== 'SUCCESS' && (
                      <ActionForm action={recoverOnePayment} submit="Recover" pendingText="…" className="space-y-1" buttonClass="btn btn-ghost btn-sm">
                        <input type="hidden" name="ref" value={p.reference} />
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!payments.length && <p className="card p-8 text-center text-muted">No payments{status || q ? ' match' : ' yet'}.</p>}
      </section>
    </>
  );
}
