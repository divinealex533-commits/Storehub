import Link from 'next/link';
import { dealOf, livePrice } from '@/lib/deal';
import Countdown from '@/components/Countdown';
import { cardPrice } from '@/lib/cardPrice';
import { stockOf } from '@/lib/stock';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { formatDate, naira } from '@/lib/format';
import { itemPreview } from '@/lib/image';
import { availableProviders } from '@/lib/payments';
import { loadStore } from '@/lib/storePage';
import { storeFromParam } from '@/lib/store';
import { features } from '@/lib/plans';
import { cashbackOn, commissionOn } from '@/lib/purchase';
import type { Metadata } from 'next';
import { buy, submitReview } from '@/app/actions/customer';
import { addToCart } from '@/app/actions/cart';
import { toggleWishlist } from '@/app/actions/wishlist';
import ActionForm from '@/components/ActionForm';
import ListingThumb from '@/components/ListingThumb';
import PayMethods from '@/components/PayMethods';
import ProductCard from '@/components/ProductCard';
import Stars from '@/components/Stars';
import ShareProduct from '@/components/ShareProduct';
import StoreFields from '@/components/StoreFields';

export const dynamic = 'force-dynamic';

const SITE = (process.env.SITE_URL ?? 'https://resellersmarketplace.store').replace(/\/$/, '');

/** Google title, description and preview picture for each product. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string; id: string }> }): Promise<Metadata> {
  const { slug, id } = await params;
  const store = await storeFromParam(slug);
  if (!store || !features(store).live) return {};
  const l = await prisma.listing.findFirst({ where: { id, storeId: store.id, active: true, hiddenByAdmin: false }, select: { title: true, description: true, platform: true, price: true, imageAt: true } });
  if (!l) return {};
  const desc = `${l.title}: ${naira(l.price)} on ${store.name}. ${l.description ? l.description.replace(/\s+/g, ' ').slice(0, 110) + ' ' : ''}Instant delivery after payment.`.slice(0, 160);
  const image = l.imageAt ? `${SITE}/api/listings/${id}/image?v=${l.imageAt.getTime()}` : `${SITE}/brand/logo-tagline.png`;
  return {
    title: `${l.title} (${naira(l.price)})`,
    description: desc,
    alternates: { canonical: `${SITE}/s/${store.slug}/p/${id}` },
    openGraph: { type: 'website', title: `${l.title} · ${naira(l.price)}`, description: desc, url: `${SITE}/s/${store.slug}/p/${id}`, images: [{ url: image }] },
    twitter: { card: 'summary_large_image', title: l.title, description: desc, images: [image] },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const { id } = await params;
  const listing = await prisma.listing.findFirst({
    where: { id, storeId: store.id, active: true, hiddenByAdmin: false },
    include: { category: true, _count: { select: { credentials: { where: { status: 'AVAILABLE' } }, orders: true } } },
  });
  if (!listing) notFound();
  const customer = await getCustomer(store.id);
  const [previews, providers, reviews, rating, bought, mine] = await Promise.all([
    prisma.credential.findMany({ where: { listingId: listing.id, status: 'AVAILABLE', previewUrl: { not: null } }, select: { previewUrl: true }, orderBy: { createdAt: 'asc' }, take: 12 }),
    availableProviders(),
    prisma.review.findMany({ where: { listingId: listing.id, hidden: false }, orderBy: { createdAt: 'desc' }, take: 20, include: { customer: { select: { name: true } } } }),
    prisma.review.aggregate({ where: { listingId: listing.id, hidden: false }, _avg: { rating: true }, _count: true }),
    customer ? prisma.order.count({ where: { customerId: customer.id, listingId: listing.id } }) : Promise.resolve(0),
    customer ? prisma.review.findUnique({ where: { customerId_listingId: { customerId: customer.id, listingId: listing.id } } }) : Promise.resolve(null),
  ]);
  const stock = stockOf(listing);
  const saved = customer ? !!(await prisma.wishlist.findUnique({ where: { customerId_listingId: { customerId: customer.id, listingId: listing.id } }, select: { id: true } })) : false;
  const cashback = await cashbackOn(livePrice(listing), await commissionOn(livePrice(listing)));
  // 3 Months & Yearly stores: "More from this store" (same category first)
  const related = f.fullStorefront
    ? (
        await prisma.listing.findMany({
          where: { storeId: store.id, active: true, hiddenByAdmin: false, id: { not: listing.id } },
          orderBy: { createdAt: 'desc' },
          take: 24,
          include: { _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } },
        })
      )
        .filter((l) => !store.hideSoldOut || stockOf(l) > 0)
        .sort((a, b) => Number(b.categoryId === listing.categoryId) - Number(a.categoryId === listing.categoryId))
        .slice(0, 4)
    : [];

  // Structured data so Google can show price, stock and stars in search results.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listing.title,
    description: (listing.description || `${listing.platform} account from ${store.name}`).slice(0, 500),
    category: listing.category?.name ?? listing.platform,
    brand: { '@type': 'Brand', name: listing.platform },
    image: listing.imageAt ? `${SITE}/api/listings/${listing.id}/image?v=${listing.imageAt.getTime()}` : `${SITE}/brand/icon-512.png`,
    url: `${SITE}/s/${store.slug}/p/${listing.id}`,
    offers: {
      '@type': 'Offer',
      price: (livePrice(listing) / 100).toFixed(2),
      priceCurrency: 'NGN',
      availability: stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: store.name },
      url: `${SITE}/s/${store.slug}/p/${listing.id}`,
    },
    ...(rating._count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: (rating._avg.rating ?? 0).toFixed(1), reviewCount: rating._count } } : {}),
  };

  return (
    <div className="container-x py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <Link href={base || '/'} className="text-sm font-medium text-accent-text">← All products</Link>
      <div className="mt-4 grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5">
          <div className="card aspect-[16/10] overflow-hidden">
            <ListingThumb id={listing.id} imageAt={listing.imageAt} platform={listing.platform} categoryId={listing.categoryId} className="text-6xl" />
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

          <section id="reviews" className="card scroll-mt-24 p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-white">Reviews</h2>
              {rating._count > 0 && <Stars value={rating._avg.rating ?? 0} count={rating._count} size="md" />}
            </div>
            {bought > 0 && (
              <div className="mb-5 rounded-xl border border-line bg-panel2/50 p-4">
                <h3 className="mb-2 text-sm font-semibold text-white">{mine ? 'Update your review' : 'You bought this. How was it?'}</h3>
                <ActionForm action={submitReview} submit={mine ? 'Update review' : 'Post review'} pendingText="Posting…" className="space-y-3" buttonClass="btn btn-primary btn-sm">
                  <StoreFields storeId={store.id} base={base} />
                  <input type="hidden" name="listingId" value={listing.id} />
                  <div>
                    <label htmlFor="rating" className="label">Your rating</label>
                    <select id="rating" name="rating" defaultValue={mine?.rating ?? 5} className="input">
                      <option value={5}>★★★★★ Excellent</option>
                      <option value={4}>★★★★ Good</option>
                      <option value={3}>★★★ Okay</option>
                      <option value={2}>★★ Poor</option>
                      <option value={1}>★ Bad</option>
                    </select>
                  </div>
                  <textarea name="comment" rows={2} maxLength={500} defaultValue={mine?.comment} placeholder="What was good or bad? (optional)" className="input text-sm" />
                </ActionForm>
              </div>
            )}
            {reviews.length ? (
              <ul className="space-y-4">
                {reviews.map((r) => (
                  <li key={r.id}>
                    <div className="flex items-center gap-2 text-sm"><Stars value={r.rating} /> <span className="font-semibold text-white">{r.customer.name.split(' ')[0]}</span> <span className="text-muted">· {formatDate(r.createdAt)}</span></div>
                    {r.comment && <p className="mt-1 text-sm text-soft">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No reviews yet.</p>
            )}
          </section>
        </div>

        <aside className="card h-fit space-y-5 p-6 lg:sticky lg:top-24">
          <div>
            <div className="text-sm font-medium uppercase tracking-wide text-muted">{listing.category ? `${listing.category.emoji} ${listing.category.name} · ` : ''}{listing.platform}</div>
            <h1 className="mt-1 font-display text-2xl font-bold text-white">{listing.title}</h1>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-store font-display text-3xl font-bold text-white">{naira(livePrice(listing))}</span>
                  {dealOf(listing) && <span className="text-lg text-muted line-through">{naira(listing.price)}</span>}
                  {dealOf(listing) && <span className="rounded-full bg-gradient-to-r from-[#F97316] to-[#DB2777] px-2.5 py-0.5 text-xs font-bold text-white">🔥 -{dealOf(listing)!.percent}%</span>}
                </div>
                {dealOf(listing) && <Countdown to={dealOf(listing)!.endsAt} prefix="⏱ Flash deal ends in" className="mt-1 block text-sm font-semibold text-[#FB923C]" />}
              </div>
              <ShareProduct listingId={listing.id} title={listing.title} price={naira(livePrice(listing))} url={base ? `${SITE}/s/${store.slug}/p/${listing.id}` : `https://${store.customDomain}/p/${listing.id}`} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className={`badge ${stock ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>{stock ? `${stock} in stock` : 'Sold out'}</span>
              {listing._count.orders > 0 && <span className="badge bg-line text-soft">{listing._count.orders} sold</span>}
              {cashback > 0 && <span className="badge bg-[#0F3B2C] text-success">🎁 {naira(cashback)} cashback</span>}
              {rating._count > 0 && <a href="#reviews"><Stars value={rating._avg.rating ?? 0} count={rating._count} /></a>}
            </div>
          </div>
          <Link href={`${base}/chat?about=${listing.id}`} className="btn btn-ghost w-full">💬 Ask the seller a question</Link>
          {stock > 0 && (
            <ActionForm action={buy} submit="Buy now" pendingText="Opening payment…" buttonClass="btn btn-primary w-full">
              <StoreFields storeId={store.id} base={base} />
              <input type="hidden" name="listingId" value={listing.id} />
              <div>
                <label htmlFor="quantity" className="label">How many?</label>
                <input id="quantity" name="quantity" type="number" min={1} max={Math.min(100, stock)} defaultValue={1} className="input" />
              </div>
              {f.coupons && (
                <div>
                  <label htmlFor="coupon" className="label">Coupon code (optional)</label>
                  <input id="coupon" name="coupon" autoComplete="off" className="input uppercase" />
                </div>
              )}
              <PayMethods
                providers={providers}
                extra={customer && (f.wallet || customer.balance > 0) ? { key: 'WALLET', hint: `balance ${naira(customer.balance)}` } : undefined}
              />
              <p className="text-sm text-muted">
                {customer ? 'Your logs appear in My account as soon as you pay.' : 'You’ll be asked to log in or sign up first.'}
              </p>
            </ActionForm>
          )}
          <div className="flex gap-2">
            {stock > 0 && f.wallet && (
              <form action={addToCart} className="flex-1">
                <StoreFields storeId={store.id} base={base} />
                <input type="hidden" name="listingId" value={listing.id} />
                <button className="btn btn-ghost w-full">🛒 Add to cart</button>
              </form>
            )}
            <form action={toggleWishlist} className="flex-1">
              <StoreFields storeId={store.id} base={base} />
              <input type="hidden" name="listingId" value={listing.id} />
              <button className={`btn w-full ${saved ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={saved}>{saved ? '❤️ Saved' : '🤍 Save'}</button>
            </form>
          </div>
          <p className="-mt-2 text-center text-xs text-muted">{saved ? 'We’ll alert you when the price drops or a flash deal starts.' : 'Save it to get an alert when the price drops.'}</p>
          {customer && f.wallet && <Link href={`${base}/account?tab=wallet`} className="btn btn-ghost w-full">Top up wallet</Link>}
          <Link href={`${base}/account?tab=help`} className="block text-center text-xs text-muted hover:text-danger">Problem with this store? Report it</Link>
        </aside>
      </div>
      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-5 font-display text-2xl font-bold text-white">More from {store.name}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {related.map((l) => (
              <ProductCard key={l.id} href={`${base}/p/${l.id}`} id={l.id} title={l.title} platform={l.platform} {...cardPrice(l)} imageAt={l.imageAt} categoryId={l.categoryId} stock={stockOf(l)} accent={f.theme ? store.accentColor : undefined} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
