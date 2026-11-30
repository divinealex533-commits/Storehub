import Link from 'next/link';
import { headers } from 'next/headers';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { decryptSecret } from '@/lib/crypto';
import { formatDate, naira, signedNaira } from '@/lib/format';
import { loadStore } from '@/lib/storePage';
import { revokeApiKey, submitDeposit } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import ApiKeyForm from '@/components/ApiKeyForm';
import CopyButton from '@/components/CopyButton';
import StoreFields from '@/components/StoreFields';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'My account' };
export const dynamic = 'force-dynamic';

const CHECKOUT_STATUS = {
  AWAITING_PAYMENT: ['Waiting for your payment', 'bg-[#3D2E0A] text-warn'],
  UNDER_REVIEW: ['Seller is checking your payment', 'bg-[#10294A] text-[#7DB8FF]'],
  COMPLETED: ['Completed', 'bg-[#0F3B2C] text-success'],
  REJECTED: ['Rejected', 'bg-[#3A1520] text-danger'],
  EXPIRED: ['Expired', 'bg-line text-soft'],
} as const;

function secretOf(enc: string) {
  try {
    return decryptSecret(enc);
  } catch {
    return { password: '(could not read)', notes: '' };
  }
}

export default async function AccountPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ bought?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const customer = await requireCustomer(store.id, base, `${base}/account`);
  const { bought } = await searchParams;

  const [orders, checkouts, txs, deposits, referrals, keys] = await Promise.all([
    prisma.order.findMany({
      where: { customerId: customer.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { listing: { select: { title: true, platform: true } }, credential: { select: { login: true, secretEnc: true } } },
    }),
    prisma.checkout.findMany({
      where: { customerId: customer.id, status: { not: 'COMPLETED' } },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { reference: true, status: true, amount: true, quantity: true, rejectReason: true, createdAt: true, listing: { select: { title: true } } },
    }),
    f.wallet ? prisma.walletTx.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' }, take: 15 }) : Promise.resolve([]),
    f.wallet ? prisma.deposit.findMany({ where: { customerId: customer.id, status: 'PENDING' }, select: { id: true, amount: true, createdAt: true } }) : Promise.resolve([]),
    f.referrals ? prisma.customer.count({ where: { referredById: customer.id } }) : Promise.resolve(0),
    f.api ? prisma.storeApiKey.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' } }) : Promise.resolve([]),
  ]);
  const earned = f.referrals ? await prisma.walletTx.aggregate({ where: { customerId: customer.id, type: 'REFERRAL' }, _sum: { amount: true } }) : null;
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
  const refLink = `${origin}${base}/signup?ref=${customer.referralCode}`;
  const bank = store.accountNumber ? store : null;

  return (
    <div className="container-x space-y-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Hi, {customer.name.split(' ')[0]}</h1>
          <p className="text-muted">{customer.email}</p>
        </div>
        {f.wallet && (
          <div className="card px-5 py-3 text-right">
            <div className="text-xs text-muted">Wallet balance</div>
            <div className="text-store font-display text-2xl font-bold text-white">{naira(customer.balance)}</div>
          </div>
        )}
      </div>
      {bought && <p className="alert-ok">Purchase complete. Your logs are below.</p>}

      {checkouts.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Payments in progress</h2>
          <ul className="divide-y divide-line">
            {checkouts.map((c) => (
              <li key={c.reference} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="text-sm">
                  <div className="text-white">{c.quantity} × {c.listing.title} · {naira(c.amount)}</div>
                  <div className="text-muted">{formatDate(c.createdAt)}{c.rejectReason ? ` · ${c.rejectReason}` : ''}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`badge ${CHECKOUT_STATUS[c.status][1]}`}>{CHECKOUT_STATUS[c.status][0]}</span>
                  {c.status === 'AWAITING_PAYMENT' && <Link href={`${base}/checkout/${c.reference}`} className="btn btn-primary btn-sm">Pay</Link>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">My orders <span className="text-sm font-normal text-muted">({orders.length})</span></h2>
        {orders.length ? (
          <ul className="space-y-3">
            {orders.map((o) => {
              const s = secretOf(o.credential.secretEnc);
              return (
                <li key={o.id} className="rounded-2xl border border-line bg-panel2/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-white">{o.listing.title}</span>
                    <span className="text-muted">{naira(o.amount)} · {formatDate(o.createdAt)}</span>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="flex items-center gap-2 rounded-lg bg-ink px-3 py-2">
                      <span className="text-xs text-muted">Login</span>
                      <span className="min-w-0 flex-1 break-all font-mono text-sm text-white">{o.credential.login}</span>
                      <CopyButton value={o.credential.login} label="Login" />
                    </div>
                    <div className="flex items-center gap-2 rounded-lg bg-ink px-3 py-2">
                      <span className="text-xs text-muted">Password</span>
                      <span className="min-w-0 flex-1 break-all font-mono text-sm text-white">{s.password}</span>
                      <CopyButton value={s.password} label="Password" />
                    </div>
                  </div>
                  {s.notes && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-ink px-3 py-2 font-mono text-xs text-soft">{s.notes}</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No orders yet. <Link href={base || '/'} className="font-semibold text-accent-text">Browse products</Link></p>
        )}
      </section>

      {f.wallet && (
        <div id="wallet" className="grid scroll-mt-24 gap-5 lg:grid-cols-2">
          <section className="card p-6">
            <h2 className="mb-1 text-lg font-semibold text-white">Top up wallet</h2>
            {bank ? (
              <>
                <p className="mb-4 text-sm text-muted">Transfer to the account below, then upload your receipt.</p>
                <div className="mb-4 rounded-xl border border-line2 bg-panel2 p-4">
                  <div className="text-sm text-muted">{bank.bankName}</div>
                  <div className="flex items-center gap-2"><span className="font-mono text-xl font-bold text-white">{bank.accountNumber}</span><CopyButton value={bank.accountNumber} label="Account number" /></div>
                  <div className="text-sm text-soft">{bank.accountName}</div>
                </div>
                <ActionForm action={submitDeposit} submit="Send for approval" pendingText="Uploading…" compress="proof" resetOnOk>
                  <StoreFields storeId={store.id} base={base} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div><label htmlFor="amount" className="label">Amount sent (₦)</label><input id="amount" name="amount" type="number" min={100} step="any" required className="input" /></div>
                    <div><label htmlFor="senderName" className="label">Sender name</label><input id="senderName" name="senderName" required className="input" /></div>
                  </div>
                  <div><label htmlFor="proof" className="label">Receipt screenshot</label><input id="proof" name="proof" type="file" accept="image/*" required className="input py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" /></div>
                </ActionForm>
                {deposits.length > 0 && (
                  <p className="mt-3 text-sm text-warn">{deposits.length} top-up{deposits.length === 1 ? '' : 's'} waiting for the seller: {deposits.map((d) => naira(d.amount)).join(', ')}</p>
                )}
              </>
            ) : (
              <p className="text-muted">The seller hasn’t added payment details yet. Please contact them.</p>
            )}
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
      )}

      {f.referrals && store.referralPercent > 0 && (
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Refer friends</h2>
          <p className="mt-1 text-sm text-muted">
            Earn {store.referralPercent}% of a friend’s first top-up{store.referralMinDeposit ? ` of ${naira(store.referralMinDeposit)} or more` : ''}, straight into your wallet.
          </p>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-line2 bg-panel2 px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-soft">{refLink}</span>
            <CopyButton value={refLink} label="Referral link" />
          </div>
          <p className="mt-3 text-sm text-soft">{referrals} friend{referrals === 1 ? '' : 's'} joined · earned {naira(earned?._sum.amount ?? 0)}</p>
        </section>
      )}

      {f.api && (
        <section className="card space-y-4 p-6">
          <div>
            <h2 className="text-lg font-semibold text-white">API (resellers)</h2>
            <p className="mt-1 text-sm text-muted">Connect your own website. Send your key as <code className="font-mono">Authorization: Bearer …</code> to <code className="font-mono">/api/store/v1/products</code>, <code className="font-mono">/balance</code> and <code className="font-mono">/orders</code>. Orders are paid from your wallet.</p>
          </div>
          <ApiKeyForm storeId={store.id} base={base} />
          {keys.length > 0 && (
            <ul className="divide-y divide-line">
              {keys.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span><span className="font-mono text-soft">{k.prefix}…</span> <span className="text-muted">{k.name}</span></span>
                  {k.revokedAt ? (
                    <span className="badge bg-line text-soft">Revoked</span>
                  ) : (
                    <form action={revokeApiKey}>
                      <StoreFields storeId={store.id} base={base} />
                      <input type="hidden" name="id" value={k.id} />
                      <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Revoke</SubmitButton>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
