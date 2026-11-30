import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { naira } from '@/lib/format';
import { releaseExpiredCheckouts } from '@/lib/purchase';
import { loadStore } from '@/lib/storePage';
import { submitCheckoutProof } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import CopyButton from '@/components/CopyButton';
import StoreFields from '@/components/StoreFields';

export const metadata = { title: 'Checkout' };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage({ params }: { params: Promise<{ slug: string; ref: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const { ref } = await params;
  const customer = await requireCustomer(store.id, base, `${base}/checkout/${ref}`);
  await releaseExpiredCheckouts(store.id);
  const c = await prisma.checkout.findFirst({ where: { reference: ref, customerId: customer.id, storeId: store.id }, include: { listing: { select: { title: true } } } });
  if (!c) notFound();
  const minutesLeft = Math.max(0, Math.ceil((c.expiresAt.getTime() - Date.now()) / 60000));

  return (
    <div className="container-x flex justify-center py-10">
      <div className="card w-full max-w-lg space-y-5 p-6 sm:p-8">
        <div>
          <p className="eyebrow">Checkout · {c.reference}</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">{c.quantity} × {c.listing.title}</h1>
          <div className="text-store mt-2 font-display text-3xl font-bold text-white">{naira(c.amount)}</div>
        </div>

        {c.status === 'AWAITING_PAYMENT' && (
          <>
            <p className="rounded-xl bg-[#3D2E0A] px-4 py-3 text-sm text-warn">Your logs are held for {minutesLeft} more minute{minutesLeft === 1 ? '' : 's'}. Pay and upload your receipt before then.</p>
            {store.accountNumber ? (
              <div className="rounded-xl border border-line2 bg-panel2 p-4">
                <div className="text-sm text-muted">Transfer exactly {naira(c.amount)} to</div>
                <div className="mt-1 text-sm text-soft">{store.bankName}</div>
                <div className="flex items-center gap-2"><span className="font-mono text-2xl font-bold text-white">{store.accountNumber}</span><CopyButton value={store.accountNumber} label="Account number" /></div>
                <div className="text-sm text-soft">{store.accountName}</div>
                <div className="mt-2 flex items-center gap-2 text-sm text-muted">Narration: <span className="font-mono text-white">{c.reference}</span><CopyButton value={c.reference} label="Reference" /></div>
              </div>
            ) : (
              <p className="alert-error">The seller hasn’t added payment details yet. Please contact them.</p>
            )}
            <ActionForm action={submitCheckoutProof} submit="I have paid · send receipt" pendingText="Uploading…" compress="proof" buttonClass="btn btn-primary w-full">
              <StoreFields storeId={store.id} base={base} />
              <input type="hidden" name="reference" value={c.reference} />
              <div><label htmlFor="senderName" className="label">Name on the account you paid from</label><input id="senderName" name="senderName" required className="input" /></div>
              <div><label htmlFor="proof" className="label">Receipt screenshot</label><input id="proof" name="proof" type="file" accept="image/*" required className="input py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" /></div>
            </ActionForm>
          </>
        )}
        {c.status === 'UNDER_REVIEW' && <p className="alert-ok">Receipt received. The seller is checking your payment; your logs will appear in My account.</p>}
        {c.status === 'COMPLETED' && <p className="alert-ok">Payment confirmed. Your logs are in My account.</p>}
        {c.status === 'REJECTED' && <p className="alert-error">The seller rejected this payment{c.rejectReason ? `: ${c.rejectReason}` : '.'}</p>}
        {c.status === 'EXPIRED' && <p className="alert-error">This checkout expired before a receipt was uploaded. Start a new order.</p>}
        <Link href={`${base}/account`} className="btn btn-ghost w-full">Go to My account</Link>
      </div>
    </div>
  );
}
