import { Check } from 'lucide-react';
import ImageInput from '@/components/ImageInput';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { daysLeft, features, PLAN_ORDER, PLANS } from '@/lib/plans';
import { getSettings, whatsappLink } from '@/lib/settings';
import { paySubscriptionOnline, submitSubscription } from '@/app/actions/seller';
import { availableProviders } from '@/lib/payments';
import Help from '@/components/Help';
import PayMethods from '@/components/PayMethods';
import ActionForm from '@/components/ActionForm';
import CopyButton from '@/components/CopyButton';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'My plan' };
export const dynamic = 'force-dynamic';

const statusBadge = {
  PENDING: 'bg-[#3D2E0A] text-warn',
  APPROVED: 'bg-[#0F3B2C] text-success',
  REJECTED: 'bg-[#3A1520] text-danger',
} as const;

export default async function SubscribePage({ searchParams }: { searchParams: Promise<{ welcome?: string; payment?: string }> }) {
  const { welcome, payment } = await searchParams;
  const { store } = await requireSeller();
  const f = features(store);
  const [s, banks, history, providers] = await Promise.all([
    getSettings(),
    prisma.bankAccount.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' } }),
    prisma.subscription.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, plan: true, amount: true, status: true, method: true, reviewNote: true, periodEnd: true, createdAt: true } }),
    availableProviders(),
  ]);
  const pending = history.find((h) => h.status === 'PENDING');
  const wa = whatsappLink(s.whatsapp, `Hello, I just paid for my ${s.name} seller plan (store: ${store.name}).`);

  return (
    <>
      <PageTitle title="My plan">
        {f.live && store.plan
          ? `You're on ${PLANS[store.plan].name} until ${formatDate(store.activeUntil!)} (${daysLeft(store.activeUntil)} days left). Paying again adds the new time on top.`
          : 'Pick a plan, pay by bank transfer, then upload your receipt. Your store opens once the admin confirms the payment.'}
      </PageTitle>
      <p className="text-sm text-muted">On every plan, {s.name} takes {s.commissionPercent}% of each item your customers buy (paid from Dashboard → Commission).</p>
      {welcome && <p className="alert-ok">Your seller account is ready. Choose a plan to open your store.</p>}
      {payment === 'success' && <p className="alert-ok">Payment received. Your plan is active.</p>}
      {payment === 'failed' && <p className="alert-error">The payment didn’t go through. Nothing was charged.</p>}
      {payment === 'pending' && <p className="rounded-xl bg-[#3D2E0A] px-4 py-3 text-sm text-warn">We’re waiting for the payment to be confirmed. Refresh in a minute.</p>}
      <Help steps={['Pick the plan you want below.', 'Pay online with Flutterwave or Paystack: your store opens instantly.', 'Or pay by bank transfer and upload the receipt: your store opens once the admin confirms.']} />

      <div className="grid gap-5 lg:grid-cols-3">
        {PLAN_ORDER.map((p) => (
          <div key={p} className={`card flex flex-col p-6 ${store.plan === p && f.live ? 'border-accent' : ''}`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white">{PLANS[p].name}</h2>
              {store.plan === p && f.live && <span className="badge bg-accent text-white">Current</span>}
            </div>
            <div className="mt-2 font-display text-3xl font-bold text-white">
              ₦{s.prices[p].toLocaleString()} <span className="text-sm font-medium text-muted">/ {PLANS[p].period}</span>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {PLANS[p].features.map((x) => (
                <li key={x} className="flex gap-2 text-soft"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />{x}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {providers.length > 0 && (
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">Pay online <span className="badge ml-1 bg-[#0F3B2C] text-success">Instant</span></h2>
          <p className="mb-4 mt-1 text-sm text-muted">Card, bank transfer or USSD. Your plan starts the moment you pay.</p>
          <ActionForm action={paySubscriptionOnline} submit="Continue to payment" pendingText="Opening payment…" className="grid gap-4 lg:grid-cols-2">
            <fieldset>
              <legend className="label">Plan</legend>
              <div className="grid gap-2">
                {PLAN_ORDER.map((p) => (
                  <label key={p} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line2 bg-panel2 px-3 py-3 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/10">
                    <input type="radio" name="plan" value={p} defaultChecked={p === (store.plan ?? 'STARTER')} className="accent-accent" />
                    <span className="flex-1 font-semibold text-white">{PLANS[p].name}</span>
                    <span className="text-soft">₦{s.prices[p].toLocaleString()}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <PayMethods providers={providers} />
          </ActionForm>
        </section>
      )}

      <h2 className="font-display text-xl font-bold text-white">Or pay by bank transfer</h2>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-white">1. Transfer to</h2>
          {banks.length ? (
            <ul className="mt-4 space-y-3">
              {banks.map((b) => (
                <li key={b.id} className="rounded-xl border border-line2 bg-panel2 p-4">
                  <div className="text-sm text-muted">{b.bankName}</div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xl font-bold text-white">{b.accountNumber}</span>
                    <CopyButton value={b.accountNumber} label="Account number" />
                  </div>
                  <div className="text-sm text-soft">{b.accountName}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-muted">The admin hasn’t added a bank account yet.{wa && <> <a href={wa} className="font-semibold text-accent-text">Message the admin</a> for payment details.</>}</p>
          )}
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost mt-4">Message the admin on WhatsApp</a>}
        </section>

        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">2. Upload your receipt</h2>
          {pending ? (
            <p className="alert-ok">Your {PLANS[pending.plan].name} payment ({naira(pending.amount)}) is waiting for approval.</p>
          ) : (
            <ActionForm action={submitSubscription} submit="Send payment for approval" pendingText="Uploading…" compress="proof" resetOnOk>
              <fieldset>
                <legend className="label">Plan</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {PLAN_ORDER.map((p) => (
                    <label key={p} className="flex cursor-pointer items-center gap-2 rounded-xl border border-line2 bg-panel2 px-3 py-3 text-sm has-[:checked]:border-accent">
                      <input type="radio" name="plan" value={p} defaultChecked={p === (store.plan ?? 'STARTER')} className="accent-accent" />
                      <span><span className="font-semibold text-white">{PLANS[p].name}</span><br /><span className="text-muted">₦{s.prices[p].toLocaleString()}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {banks.length > 1 && (
                <div>
                  <label htmlFor="bankAccountId" className="label">Account you paid into</label>
                  <select id="bankAccountId" name="bankAccountId" className="input">
                    {banks.map((b) => <option key={b.id} value={b.id}>{b.bankName} · {b.accountNumber}</option>)}
                  </select>
                </div>
              )}
              {banks.length === 1 && <input type="hidden" name="bankAccountId" value={banks[0]!.id} />}
              <div>
                <label htmlFor="senderName" className="label">Name on the account you paid from</label>
                <input id="senderName" name="senderName" required className="input" />
              </div>
              <div>
                <label htmlFor="proof" className="label">Receipt screenshot</label>
                <ImageInput id="proof" name="proof" required maxSide={1600} className="input py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" />
              </div>
            </ActionForm>
          )}
        </section>
      </div>

      {history.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Payment history</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Status</th><th>Covers until</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="text-muted">{formatDate(h.createdAt)}</td>
                    <td className="text-white">{PLANS[h.plan].name} <span className="text-xs text-muted">({h.method === 'online' ? 'online' : 'transfer'})</span></td>
                    <td>{naira(h.amount)}</td>
                    <td>
                      <span className={`badge ${statusBadge[h.status]}`}>{h.status.toLowerCase()}</span>
                      {h.reviewNote && <div className="mt-1 text-xs text-muted">{h.reviewNote}</div>}
                    </td>
                    <td className="text-muted">{h.periodEnd ? formatDate(h.periodEnd) : '—'}</td>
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
