import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import { whatsappLink } from '@/lib/settings';
import { adjustResellerBalance, reviewApiKey, setUserPassword } from '@/app/actions/admin';
import SetPasswordForm from '@/components/SetPasswordForm';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import StatCard from '@/components/StatCard';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Marketplace API' };
export const dynamic = 'force-dynamic';

export default async function AdminApi() {
  const [pending, resellers, apiSales, keys] = await Promise.all([
    prisma.apiKey.findMany({ where: { approved: false, rejectedAt: null, revokedAt: null }, orderBy: { createdAt: 'asc' }, include: { user: { select: { name: true, email: true, phone: true, createdAt: true } } } }),
    prisma.user.findMany({ where: { role: 'RESELLER' }, orderBy: { createdAt: 'desc' }, take: 200, include: { _count: { select: { apiKeys: { where: { approved: true, revokedAt: null } } } } } }),
    prisma.order.aggregate({ where: { source: 'api', customer: { resellerId: { not: null } } }, _sum: { amount: true, commission: true }, _count: true }),
    prisma.apiKey.findMany({ where: { approved: true, revokedAt: null }, orderBy: { lastUsedAt: 'desc' }, take: 50, include: { user: { select: { name: true } } } }),
  ]);
  const spentBy = await prisma.resellerTx.groupBy({ by: ['userId'], where: { type: 'purchase', userId: { in: resellers.map((r) => r.id) } }, _sum: { amount: true } });
  const spentOf = (id: string) => -(spentBy.find((x) => x.userId === id)?._sum.amount ?? 0);
  const held = resellers.reduce((a, r) => a + r.balance, 0);

  return (
    <>
      <PageTitle title="Marketplace API" action={<Link href="/developers" className="btn btn-ghost btn-sm">Open the docs</Link>}>
        Resellers buying from every store through the API, from their own websites.
      </PageTitle>
      <Help steps={['Resellers sign up at /api-signup, top up a wallet and request a key.', 'Approve keys you trust below. Until then the key doesn’t work.', `API sales pay sellers normally and you keep your commission on each one.`]} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="API sales" value={naira(apiSales._sum.amount ?? 0)} hint={`${apiSales._count} items`} />
        <StatCard label="Your commission from API" value={naira(apiSales._sum.commission ?? 0)} tone="success" />
        <StatCard label="Reseller wallets" value={naira(held)} hint="Money held for resellers" tone="warn" />
        <StatCard label="Resellers" value={resellers.length} hint={`${keys.length} active keys`} />
      </div>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Key requests <span className="text-sm font-normal text-muted">({pending.length})</span></h2>
        {pending.length ? (
          <ul className="space-y-3">
            {pending.map((k) => {
              const wa = whatsappLink(k.user.phone);
              return (
                <li key={k.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-panel2/50 p-4 text-sm">
                  <div className="min-w-0">
                    <div className="font-semibold text-white">{k.user.name} <span className="font-normal text-muted">· {k.user.email} · {k.user.phone}</span></div>
                    <div className="mt-1 text-soft">“{k.name}”: {k.purpose}</div>
                    <div className="text-xs text-muted">Asked {formatDate(k.createdAt)} · account since {formatDate(k.user.createdAt)}</div>
                  </div>
                  <div className="flex gap-2">
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">WhatsApp</a>}
                    <form action={reviewApiKey}>
                      <input type="hidden" name="id" value={k.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Reject</SubmitButton>
                    </form>
                    <form action={reviewApiKey}>
                      <input type="hidden" name="id" value={k.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <SubmitButton className="btn btn-primary btn-sm" pendingText="…">Approve</SubmitButton>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-4 text-center text-muted">No key requests waiting.</p>
        )}
      </section>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Resellers</h2>
        {resellers.length ? (
          <ul className="divide-y divide-line">
            {resellers.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="font-semibold text-white">{r.name} {r.banned && <span className="badge ml-1 bg-[#3A1520] text-danger">Banned</span>}</div>
                  <div className="text-muted">{r.email} · {r.phone} · joined {formatDate(r.createdAt)}</div>
                  <div className="text-soft">Wallet {naira(r.balance)} · spent {naira(spentOf(r.id))} · {r._count.apiKeys} active key{r._count.apiKeys === 1 ? '' : 's'}</div>
                </div>
                <details>
                  <summary className="btn btn-ghost btn-sm cursor-pointer list-none">Adjust wallet</summary>
                  <ActionForm action={adjustResellerBalance} submit="Save" pendingText="…" className="mt-2 w-64 space-y-2" buttonClass="btn btn-primary btn-sm w-full" resetOnOk>
                    <input type="hidden" name="id" value={r.id} />
                    <input name="amount" type="number" step="any" required placeholder="₦ amount (minus to remove)" className="input py-2 text-sm" />
                    <input name="reason" placeholder="Reason" className="input py-2 text-sm" />
                  </ActionForm>
                </details>
                <div className="w-full"><SetPasswordForm action={setUserPassword} id={r.id} min={8} /></div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-muted">No resellers yet. Share <span className="font-mono">/developers</span> with people who run their own sites.</p>
        )}
      </section>
    </>
  );
}
