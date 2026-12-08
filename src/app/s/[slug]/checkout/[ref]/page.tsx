import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BadgeCheck, Lock, PackageCheck, ShieldCheck, Star, Wallet, Zap } from 'lucide-react';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { formatDate, naira } from '@/lib/format';
import { availableProviders, confirmPayment } from '@/lib/payments';
import { releaseExpiredCheckouts } from '@/lib/purchase';
import { loadStore } from '@/lib/storePage';
import { payCheckout, payCheckoutFromWallet } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import ListingThumb from '@/components/ListingThumb';
import PayMethods from '@/components/PayMethods';
import StoreFields from '@/components/StoreFields';
import Countdown from '@/components/ui/Countdown';

export const metadata = { title: 'Checkout' };
export const dynamic = 'force-dynamic';

const HOLD_MS = 30 * 60 * 1000;

function Steps({ at }: { at: 1 | 2 | 3 }) {
  const steps = ['Order', 'Pay', 'Get your logs'];
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Checkout steps">
      {steps.map((s, i) => {
        const n = (i + 1) as 1 | 2 | 3;
        const done = n < at || at === 3;
        const now = n === at && at !== 3;
        return (
          <li key={s} className="flex flex-1 items-center gap-2" aria-current={now ? 'step' : undefined}>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-success text-ink' : now ? 'bg-store bg-accent text-white ring-4 ring-accent/20' : 'border border-line2 text-muted'}`}>{done ? '✓' : n}</span>
            <span className={`hidden sm:inline ${now || done ? 'font-semibold text-white' : 'text-muted'}`}>{s}</span>
            {i < steps.length - 1 && <span className={`h-px flex-1 ${done ? 'bg-success/60' : 'bg-line2'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ slug: string; ref: string }>; searchParams: Promise<{ payment?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const { ref } = await params;
  const { payment } = await searchParams;
  const customer = await requireCustomer(store.id, base, `${base}/checkout/${ref}`);
  const include = { listing: { select: { id: true, title: true, platform: true, imageAt: true, price: true } } } as const;
  let c = await prisma.checkout.findFirst({ where: { reference: ref, customerId: customer.id, storeId: store.id }, include });
  if (!c) notFound();

  // Came back from the payment page before the gateway confirmed: check once more.
  if (c.status === 'AWAITING_PAYMENT') {
    const pending = await prisma.payment.findFirst({ where: { checkoutId: c.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
    if (pending) {
      await confirmPayment(pending.reference);
      c = (await prisma.checkout.findUnique({ where: { id: c.id }, include }))!;
    }
  }
  await releaseExpiredCheckouts(store.id);
  c = (await prisma.checkout.findUnique({ where: { id: c.id }, include }))!;
  const [providers, rating, delivered, fresh] = await Promise.all([
    availableProviders(),
    prisma.review.aggregate({ where: { storeId: store.id, hidden: false }, _avg: { rating: true }, _count: true }),
    prisma.order.count({ where: { storeId: store.id } }),
    prisma.customer.findUnique({ where: { id: customer.id }, select: { balance: true } }),
  ]);
  const balance = fresh?.balance ?? 0;
  const canWallet = (f.wallet || balance > 0) && balance >= c.amount;
  const at: 1 | 2 | 3 = c.status === 'COMPLETED' ? 3 : 2;
  const full = c.listing.price * c.quantity;

  return (
    <div className="container-x py-8 sm:py-12">
      <Link href={`${base}/p/${c.listing.id}`} className="text-sm font-medium text-accent-text">← Back to product</Link>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold text-white">Checkout</h1>
        <div className="w-full max-w-md"><Steps at={at} /></div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        {/* Left: what to do now */}
        <section className="card p-6 sm:p-8">
          {c.status === 'AWAITING_PAYMENT' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-white">Pay for your order</h2>
                  <p className="mt-1 text-sm text-muted">Card, bank transfer or USSD. Your logs appear the moment you pay.</p>
                </div>
                <Countdown until={c.expiresAt.toISOString()} totalMs={HOLD_MS} />
              </div>
              {payment === 'failed' && <p className="alert-error mt-5">The payment didn’t go through and you weren’t charged. Try again below.</p>}
              {payment === 'pending' && <p className="mt-5 rounded-xl bg-[#3D2E0A] px-4 py-3 text-sm text-warn">We’re waiting for your bank to confirm. If you paid, refresh this page in a minute.</p>}
              {canWallet && (
                <div className="mt-6 rounded-2xl border border-success/40 bg-[#0F3B2C]/30 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F3B2C] text-success"><Wallet className="h-5 w-5" aria-hidden="true" /></span>
                      <div>
                        <div className="font-semibold text-white">Pay from your wallet</div>
                        <div className="text-xs text-muted">{naira(balance)} available · instant, no payment page</div>
                      </div>
                    </div>
                    <ActionForm action={payCheckoutFromWallet} submit={`Pay ${naira(c.amount)} now`} pendingText="Paying…" className="space-y-2" buttonClass="btn bg-success font-semibold text-ink hover:brightness-110">
                      <StoreFields storeId={store.id} base={base} />
                      <input type="hidden" name="reference" value={c.reference} />
                    </ActionForm>
                  </div>
                </div>
              )}
              {canWallet && <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-muted"><span className="h-px flex-1 bg-line" />or pay online<span className="h-px flex-1 bg-line" /></div>}
              {!canWallet && f.wallet && balance > 0 && (
                <p className="mt-5 text-sm text-muted">Your wallet has {naira(balance)}, which isn’t enough for this order. <Link href={`${base}/account?tab=wallet`} className="text-accent-text">Top up</Link> or pay online below.</p>
              )}
              <ActionForm action={payCheckout} submit={<><Lock className="h-4 w-4" aria-hidden="true" /> Pay {naira(c.amount)}</>} pendingText="Opening secure payment…" className={`${canWallet ? '' : 'mt-6 '}space-y-5`} buttonClass="btn btn-primary w-full py-3.5 text-base">
                <StoreFields storeId={store.id} base={base} />
                <input type="hidden" name="reference" value={c.reference} />
                <PayMethods providers={providers} label="Choose how to pay" />
              </ActionForm>
              <div className="mt-6 grid gap-3 text-xs text-muted sm:grid-cols-3">
                <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" /> Secure payment page</div>
                <div className="flex items-center gap-2"><Zap className="h-4 w-4 text-warn" aria-hidden="true" /> Instant delivery</div>
                <div className="flex items-center gap-2"><Lock className="h-4 w-4 text-accent-text" aria-hidden="true" /> We never see your card</div>
              </div>
              <div className="mt-8 border-t border-line pt-6">
                <h3 className="text-sm font-semibold text-white">What happens next</h3>
                <ol className="mt-3 space-y-3 text-sm">
                  {[
                    ['You pay', 'On the secure Paystack or Flutterwave page: card, transfer or USSD.'],
                    ['We deliver instantly', `Your ${c.quantity === 1 ? 'login appears' : `${c.quantity} logins appear`} in My orders the second payment is confirmed.`],
                    ['You’re protected', 'Login not working? Report it from My orders for a replacement or refund.'],
                  ].map(([t, d], i) => (
                    <li key={t} className="flex gap-3">
                      <span className="bg-store flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">{i + 1}</span>
                      <span><b className="text-white">{t}.</b> <span className="text-muted">{d}</span></span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
          {c.status === 'COMPLETED' && (
            <div className="flex flex-col items-center py-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#0F3B2C] text-3xl text-success">✓</span>
              <h2 className="mt-4 text-2xl font-semibold text-white">Payment received</h2>
              <p className="mt-1 text-muted">Your {c.quantity === 1 ? 'log is' : `${c.quantity} logs are`} ready{c.paidAt ? ` · paid ${formatDate(c.paidAt)}` : ''}.</p>
              <Link href={`${base}/account?tab=orders`} className="btn btn-primary mt-6 px-8">See my logs →</Link>
            </div>
          )}
          {c.status === 'REFUNDED' && (
            <div className="flex flex-col items-center py-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#10294A] text-3xl text-[#7DB8FF]">↩</span>
              <h2 className="mt-4 text-2xl font-semibold text-white">Refunded to your wallet</h2>
              <p className="mt-1 max-w-sm text-muted">This item sold out while you were paying, so your {naira(c.amount)} was added to your wallet here. Use it for anything in the store.</p>
              <Link href={`${base}/account?tab=wallet`} className="btn btn-primary mt-6">Open my wallet</Link>
            </div>
          )}
          {c.status === 'EXPIRED' && (
            <div className="flex flex-col items-center py-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-line text-3xl text-muted">⏱</span>
              <h2 className="mt-4 text-2xl font-semibold text-white">This order ended</h2>
              <p className="mt-1 max-w-sm text-muted">It wasn’t paid within 30 minutes, so the logs were released. You weren’t charged.</p>
              <Link href={`${base}/p/${c.listing.id}`} className="btn btn-primary mt-6">Order again</Link>
            </div>
          )}
        </section>

        {/* Right: summary */}
        <aside className="card h-fit overflow-hidden lg:sticky lg:top-24">
          <div className="flex items-center gap-4 border-b border-line p-5">
            <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl"><ListingThumb id={c.listing.id} imageAt={c.listing.imageAt} platform={c.listing.platform} className="text-xl" /></div>
            <div className="min-w-0">
              <div className="text-xs font-medium uppercase tracking-wide text-muted">{c.listing.platform}</div>
              <div className="font-semibold text-white">{c.listing.title}</div>
              <div className="text-xs text-muted">Sold by {store.name}</div>
            </div>
          </div>
          <dl className="space-y-2.5 p-5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Price</dt><dd className="text-soft">{naira(c.listing.price)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Quantity</dt><dd className="text-soft">× {c.quantity}</dd></div>
            {c.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Coupon ({c.discount}%)</dt><dd className="text-success">−{naira(full - c.amount)}</dd></div>}
            <div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold text-white">Total</dt><dd className="text-store font-display text-2xl font-bold text-white">{naira(c.amount)}</dd></div>
          </dl>
          <div className="space-y-2 border-t border-line p-5 text-sm">
            <div className="flex items-center gap-2 font-semibold text-white"><BadgeCheck className="text-store h-4 w-4 text-accent-text" aria-hidden="true" /> {store.name}</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {rating._count > 0 && <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 text-warn" aria-hidden="true" />{(rating._avg.rating ?? 0).toFixed(1)} ({rating._count} reviews)</span>}
              <span className="flex items-center gap-1"><PackageCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />{delivered.toLocaleString()} orders delivered</span>
            </div>
          </div>
          <div className="border-t border-line bg-panel2/50 px-5 py-3 text-xs text-muted">Order <span className="font-mono text-soft">{c.reference}</span> · {customer.email}</div>
        </aside>
      </div>
    </div>
  );
}
