import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireReseller } from '@/lib/auth';
import { formatDate, naira, signedNaira } from '@/lib/format';
import { availableProviders } from '@/lib/payments';
import { resellerTopup, revokeResellerKey } from '@/app/actions/reseller';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import PayMethods from '@/components/PayMethods';
import ResellerKeyForm from '@/components/ResellerKeyForm';
import StatCard from '@/components/StatCard';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Wallet & keys' };
export const dynamic = 'force-dynamic';

export default async function ResellerHome({ searchParams }: { searchParams: Promise<{ welcome?: string; payment?: string }> }) {
  const { welcome, payment } = await searchParams;
  const user = await requireReseller();
  const [keys, txs, providers, spent, bought] = await Promise.all([
    prisma.apiKey.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } }),
    prisma.resellerTx.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 15 }),
    availableProviders(),
    prisma.resellerTx.aggregate({ where: { userId: user.id, type: 'purchase' }, _sum: { amount: true } }),
    prisma.order.count({ where: { source: 'api', customer: { resellerId: user.id } } }),
  ]);
  const active = keys.filter((k) => k.approved && !k.revokedAt).length;
  const pending = keys.filter((k) => !k.approved && !k.rejectedAt && !k.revokedAt).length;

  return (
    <>
      <PageTitle title="Wallet & API keys">Buy from every store on the marketplace from your own website.</PageTitle>
      {welcome && <p className="alert-ok">Your API account is ready. Top up your wallet and request a key to start.</p>}
      {payment === 'success' && <p className="alert-ok">Payment received. Your wallet has been topped up.</p>}
      {payment === 'failed' && <p className="alert-error">The payment didn’t go through. Nothing was charged.</p>}
      {payment === 'pending' && <p className="rounded-xl bg-[#3D2E0A] px-4 py-3 text-sm text-warn">We’re waiting for your payment to be confirmed. Refresh in a minute.</p>}
      <Help
        open={keys.length === 0}
        steps={[
          'Top up your wallet below. Every API purchase is paid from it.',
          'Request an API key and say what it’s for. The admin approves it, usually quickly.',
          <>Call the API from your website. Read the <Link href="/developers" className="font-semibold text-accent-text">API docs</Link> for every endpoint and example code.</>,
          'Each purchase returns the logins straight away, and stays in “My purchases”.',
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Wallet" value={naira(user.balance)} tone="success" />
        <StatCard label="Items bought" value={bought.toLocaleString()} />
        <StatCard label="Spent" value={naira(-(spent._sum.amount ?? 0))} />
        <StatCard label="Active keys" value={active} hint={pending ? `${pending} waiting for approval` : undefined} tone={pending ? 'warn' : undefined} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-1 text-lg font-semibold text-white">Top up wallet</h2>
          <p className="mb-4 text-sm text-muted">Paid online and added instantly. Minimum ₦1,000.</p>
          <ActionForm action={resellerTopup} submit="Top up" pendingText="Opening payment…">
            <div>
              <label htmlFor="amount" className="label">Amount (₦)</label>
              <input id="amount" name="amount" type="number" min={1000} step="any" required placeholder="20000" className="input" />
            </div>
            <PayMethods providers={providers} />
          </ActionForm>
        </section>
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Wallet history</h2>
          {txs.length ? (
            <ul className="divide-y divide-line">
              {txs.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0"><div className="truncate text-soft">{t.description}</div><div className="text-xs text-muted">{formatDate(t.createdAt)}</div></div>
                  <span className={t.amount < 0 ? 'text-danger' : 'text-success'}>{signedNaira(t.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No activity yet.</p>
          )}
        </section>
      </div>

      <section className="card space-y-5 p-6">
        <div>
          <h2 className="text-lg font-semibold text-white">API keys</h2>
          <p className="mt-1 text-sm text-muted">Keep keys secret: anyone with a key can spend your wallet. Revoke a key straight away if it leaks.</p>
        </div>
        <ResellerKeyForm />
        {keys.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Name</th><th>Key</th><th>Status</th><th>Last used</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td className="text-white">{k.name}</td>
                    <td className="font-mono text-soft">{k.prefix}…</td>
                    <td>
                      {k.revokedAt ? <span className="badge bg-line text-soft">Revoked</span>
                        : k.rejectedAt ? <span className="badge bg-[#3A1520] text-danger">Rejected</span>
                        : k.approved ? <span className="badge bg-[#0F3B2C] text-success">Active</span>
                        : <span className="badge bg-[#3D2E0A] text-warn">Waiting for approval</span>}
                    </td>
                    <td className="text-muted">{k.lastUsedAt ? formatDate(k.lastUsedAt) : 'Never'}</td>
                    <td>
                      {!k.revokedAt && (
                        <form action={revokeResellerKey}>
                          <input type="hidden" name="id" value={k.id} />
                          <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Revoke</SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
