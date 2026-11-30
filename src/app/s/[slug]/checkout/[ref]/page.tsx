import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { naira } from '@/lib/format';
import { availableProviders, confirmPayment } from '@/lib/payments';
import { releaseExpiredCheckouts } from '@/lib/purchase';
import { loadStore } from '@/lib/storePage';
import { payCheckout } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import PayMethods from '@/components/PayMethods';
import StoreFields from '@/components/StoreFields';

export const metadata = { title: 'Checkout' };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ slug: string; ref: string }>; searchParams: Promise<{ payment?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const { ref } = await params;
  const { payment } = await searchParams;
  const customer = await requireCustomer(store.id, base, `${base}/checkout/${ref}`);
  let c = await prisma.checkout.findFirst({ where: { reference: ref, customerId: customer.id, storeId: store.id }, include: { listing: { select: { title: true } } } });
  if (!c) notFound();

  // Came back from the payment page but the gateway hadn't confirmed yet: check once more.
  if (c.status === 'AWAITING_PAYMENT') {
    const pending = await prisma.payment.findFirst({ where: { checkoutId: c.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
    if (pending) {
      await confirmPayment(pending.reference);
      c = (await prisma.checkout.findUnique({ where: { id: c.id }, include: { listing: { select: { title: true } } } }))!;
    }
  }
  await releaseExpiredCheckouts(store.id);
  const providers = await availableProviders();
  const minutesLeft = Math.max(0, Math.ceil((c.expiresAt.getTime() - Date.now()) / 60000));

  return (
    <div className="container-x flex justify-center py-10">
      <div className="card w-full max-w-lg space-y-5 p-6 sm:p-8">
        <div>
          <p className="eyebrow">Order {c.reference}</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">{c.quantity} × {c.listing.title}</h1>
          <div className="text-store mt-2 font-display text-3xl font-bold text-white">{naira(c.amount)}</div>
          {c.discount > 0 && <p className="text-sm text-success">{c.discount}% coupon discount applied</p>}
        </div>

        {c.status === 'COMPLETED' && (
          <>
            <p className="alert-ok">Payment received. Your logs are ready.</p>
            <Link href={`${base}/account`} className="btn btn-primary w-full">See my logs</Link>
          </>
        )}
        {c.status === 'REFUNDED' && <p className="alert-ok">This item sold out while you were paying, so your {naira(c.amount)} was added to your wallet in this store.</p>}
        {c.status === 'EXPIRED' && <p className="alert-error">This order ended before payment finished. Your logs were released, but you can start a new order any time.</p>}
        {c.status === 'AWAITING_PAYMENT' && (
          <>
            {payment === 'failed' && <p className="alert-error">The payment didn’t go through. You can try again below.</p>}
            {payment === 'pending' && <p className="rounded-xl bg-[#3D2E0A] px-4 py-3 text-sm text-warn">We’re waiting for the payment to be confirmed. If you paid, refresh this page in a minute.</p>}
            <p className="text-sm text-muted">Your logs are held for {minutesLeft} more minute{minutesLeft === 1 ? '' : 's'}.</p>
            <ActionForm action={payCheckout} submit={`Pay ${naira(c.amount)}`} pendingText="Opening payment…" buttonClass="btn btn-primary w-full">
              <StoreFields storeId={store.id} base={base} />
              <input type="hidden" name="reference" value={c.reference} />
              <PayMethods providers={providers} />
            </ActionForm>
          </>
        )}
        <Link href={`${base}/account`} className="btn btn-ghost w-full">Go to My account</Link>
      </div>
    </div>
  );
}
