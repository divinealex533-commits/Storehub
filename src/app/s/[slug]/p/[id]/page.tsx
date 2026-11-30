import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { naira } from '@/lib/format';
import { itemPreview } from '@/lib/image';
import { loadStore } from '@/lib/storePage';
import { buy } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import ListingThumb from '@/components/ListingThumb';
import StoreFields from '@/components/StoreFields';

export const dynamic = 'force-dynamic';

export default async function ProductPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const { id } = await params;
  const listing = await prisma.listing.findFirst({
    where: { id, storeId: store.id, active: true, hiddenByAdmin: false },
    include: { category: true, _count: { select: { credentials: { where: { status: 'AVAILABLE' } }, orders: true } } },
  });
  if (!listing) notFound();
  const [customer, previews] = await Promise.all([
    getCustomer(store.id),
    prisma.credential.findMany({ where: { listingId: listing.id, status: 'AVAILABLE', previewUrl: { not: null } }, select: { previewUrl: true }, orderBy: { createdAt: 'asc' }, take: 12 }),
  ]);
  const stock = listing._count.credentials;

  return (
    <div className="container-x py-8">
      <Link href={base || '/'} className="text-sm font-medium text-accent-text">← All products</Link>
      <div className="mt-4 grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5">
          <div className="card aspect-[16/10] overflow-hidden">
            <ListingThumb id={listing.id} imageAt={listing.imageAt} platform={listing.platform} className="text-6xl" />
          </div>
          {listing.description && (
            <section className="card p-6">
              <h2 className="mb-2 font-semibold text-white">Details</h2>
              <p className="whitespace-pre-line text-soft">{listing.description}</p>
            </section>
          )}
          {previews.length > 0 && (
            <section className="card p-6">
              <h2 className="mb-3 font-semibold text-white">Preview what you get</h2>
              <ul className="space-y-2 text-sm">
                {previews.map((p, i) => {
                  const v = itemPreview(p.previewUrl, i + 1);
                  return (
                    <li key={i} className="truncate rounded-lg bg-panel2 px-3 py-2 font-mono text-soft">
                      {v.url ? <a href={v.url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent-text">{v.preview}</a> : v.preview}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <aside className="card h-fit space-y-5 p-6 lg:sticky lg:top-24">
          <div>
            <div className="text-sm font-medium uppercase tracking-wide text-muted">{listing.category ? `${listing.category.emoji} ${listing.category.name} · ` : ''}{listing.platform}</div>
            <h1 className="mt-1 font-display text-2xl font-bold text-white">{listing.title}</h1>
            <div className="text-store mt-3 font-display text-3xl font-bold text-white">{naira(listing.price)}</div>
            <div className="mt-2 flex gap-2 text-sm">
              <span className={`badge ${stock ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>{stock ? `${stock} in stock` : 'Sold out'}</span>
              {listing._count.orders > 0 && <span className="badge bg-line text-soft">{listing._count.orders} sold</span>}
            </div>
          </div>
          {stock > 0 && (
            <ActionForm action={buy} submit={f.wallet ? 'Buy now' : 'Buy now · pay by transfer'} pendingText="Processing…" buttonClass="btn btn-primary w-full">
              <StoreFields storeId={store.id} base={base} />
              <input type="hidden" name="listingId" value={listing.id} />
              <div>
                <label htmlFor="quantity" className="label">Quantity</label>
                <input id="quantity" name="quantity" type="number" min={1} max={Math.min(100, stock)} defaultValue={1} className="input" />
              </div>
              {f.coupons && (
                <div>
                  <label htmlFor="coupon" className="label">Coupon code (optional)</label>
                  <input id="coupon" name="coupon" autoComplete="off" className="input uppercase" />
                </div>
              )}
              <p className="text-sm text-muted">
                {!customer
                  ? 'You’ll be asked to log in or sign up first.'
                  : f.wallet
                    ? `Paid from your wallet (balance ${naira(customer.balance)}). Your logs show instantly in My account.`
                    : 'You’ll get the seller’s bank details. Upload your receipt, and your logs appear once the seller confirms.'}
              </p>
            </ActionForm>
          )}
          {customer && f.wallet && (
            <Link href={`${base}/account#wallet`} className="btn btn-ghost w-full">Top up wallet</Link>
          )}
        </aside>
      </div>
    </div>
  );
}
