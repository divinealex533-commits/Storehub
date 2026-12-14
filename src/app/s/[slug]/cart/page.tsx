import Link from 'next/link';
import type { Metadata } from 'next';
import { loadStore } from '@/lib/storePage';
import { getCustomer } from '@/lib/customerAuth';
import { availableProviders } from '@/lib/payments';
import { cartItems } from '@/lib/cart';
import { naira } from '@/lib/format';
import { payCart, updateCart } from '@/app/actions/cart';
import ActionForm from '@/components/ActionForm';
import ListingThumb from '@/components/ListingThumb';
import PayMethods from '@/components/PayMethods';
import StoreFields from '@/components/StoreFields';

export const metadata: Metadata = { title: 'Cart', robots: { index: false } };

export default async function CartPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ added?: string; topped?: string }> }) {
  const { store, base, f } = await loadStore(params);
  const sp = await searchParams;
  const [customer, { items, total }, providers] = await Promise.all([getCustomer(store.id), cartItems(store.id), availableProviders()]);
  const enough = !!customer && customer.balance >= total;
  const short = customer ? Math.max(0, total - customer.balance) : total;

  return (
    <div className="container-x max-w-3xl space-y-6 py-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-white">🛒 Your cart</h1>
        <p className="mt-1 text-soft">Add a few products, then pay once.</p>
      </div>
      {sp.added && <p className="alert-ok">Added to your cart.</p>}
      {sp.topped && <p className="alert-ok">Top-up received{enough ? '. Tap “Pay from wallet” to finish.' : '. If your balance hasn’t updated yet, refresh in a few seconds.'}</p>}

      {!items.length ? (
        <div className="card space-y-3 p-10 text-center">
          <p className="text-muted">Your cart is empty.</p>
          <Link href={`${base || '/'}#shop`} className="btn btn-primary">Shop products</Link>
        </div>
      ) : (
        <>
          <ul className="card divide-y divide-line">
            {items.map((i) => (
              <li key={i.listing.id} className="flex gap-3 p-4">
                <Link href={`${base}/p/${i.listing.id}`} className="h-16 w-24 shrink-0 overflow-hidden rounded-lg">
                  <ListingThumb id={i.listing.id} imageAt={i.listing.imageAt} platform={i.listing.platform} categoryId={i.listing.categoryId} />
                </Link>
                <div className="min-w-0 flex-1 space-y-1">
                  <Link href={`${base}/p/${i.listing.id}`} className="line-clamp-2 font-semibold text-white hover:underline">{i.listing.title}</Link>
                  <div className="text-sm text-muted">{naira(i.unit)} each</div>
                  {i.stock <= 0 ? (
                    <p className="text-sm font-semibold text-danger">Sold out: it will be skipped.</p>
                  ) : i.qty < i.wanted ? (
                    <p className="text-sm font-semibold text-warn">Only {i.stock} left, so your cart has {i.qty}.</p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <form action={updateCart} className="flex items-center gap-2">
                      <StoreFields storeId={store.id} base={base} />
                      <input type="hidden" name="listingId" value={i.listing.id} />
                      <label className="sr-only" htmlFor={`q-${i.listing.id}`}>How many</label>
                      <input id={`q-${i.listing.id}`} name="quantity" type="number" min={1} max={Math.max(1, Math.min(50, i.stock))} defaultValue={Math.max(1, i.qty)} className="input w-20 py-1.5 text-sm" />
                      <button className="btn btn-ghost btn-sm">Update</button>
                    </form>
                    <form action={updateCart}>
                      <StoreFields storeId={store.id} base={base} />
                      <input type="hidden" name="listingId" value={i.listing.id} />
                      <input type="hidden" name="quantity" value="0" />
                      <button className="btn btn-ghost btn-sm text-danger">Remove</button>
                    </form>
                  </div>
                </div>
                <div className="shrink-0 text-right font-display font-bold text-white">{naira(i.line)}</div>
              </li>
            ))}
          </ul>

          <div className="card space-y-4 p-6">
            <div className="flex items-baseline justify-between">
              <span className="text-soft">Total</span>
              <span className="font-display text-3xl font-bold text-white">{naira(total)}</span>
            </div>
            {!customer ? (
              <Link href={`${base}/login?next=${encodeURIComponent(`${base}/cart`)}`} className="btn btn-primary w-full">Log in to pay</Link>
            ) : total <= 0 ? (
              <p className="text-muted">Everything in your cart is sold out.</p>
            ) : enough ? (
              <ActionForm action={payCart} submit={`Pay ${naira(total)} from wallet`} pendingText="Buying…" buttonClass="btn btn-primary w-full">
                <StoreFields storeId={store.id} base={base} />
                <input type="hidden" name="method" value="WALLET" />
                <p className="text-sm text-muted">Wallet balance: {naira(customer.balance)}. Your logs arrive instantly in My orders.</p>
              </ActionForm>
            ) : f.wallet ? (
              <ActionForm action={payCart} submit={`Top up ${naira(Math.ceil(short / 10000) * 10000)} and come back`} pendingText="Opening payment…" buttonClass="btn btn-primary w-full">
                <StoreFields storeId={store.id} base={base} />
                <p className="text-sm text-muted">Your wallet has {naira(customer.balance)}. Pay the difference, then come back here and tap Pay from wallet.</p>
                <PayMethods providers={providers} />
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">This store takes one product per payment. Open each product and tap Buy now.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
