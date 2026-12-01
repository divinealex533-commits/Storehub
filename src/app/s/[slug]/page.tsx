import Link from 'next/link';
import CategoryIcon from '@/components/CategoryIcon';
import { prisma } from '@/lib/db';
import { loadStore } from '@/lib/storePage';
import ProductCard from '@/components/ProductCard';

export const dynamic = 'force-dynamic';

export default async function Storefront({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; cat?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null; // the layout shows "store closed"
  const sp = await searchParams;
  const q = f.fullStorefront ? sp.q?.trim() : undefined;
  const cat = f.fullStorefront ? sp.cat : undefined;

  const all = await prisma.listing.findMany({
    where: {
      storeId: store.id,
      active: true,
      hiddenByAdmin: false,
      ...(cat ? { categoryId: cat } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { platform: { contains: q, mode: 'insensitive' } }] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    include: { category: true, _count: { select: { credentials: { where: { status: 'AVAILABLE' } }, orders: true } } },
  });
  // Sellers can choose to hide sold-out products
  const listings = store.hideSoldOut ? all.filter((l) => l._count.credentials > 0) : all;
  const ratings = await prisma.review.groupBy({ by: ['listingId'], where: { storeId: store.id, hidden: false }, _avg: { rating: true }, _count: true });
  const ratingOf = (id: string) => {
    const r = ratings.find((x) => x.listingId === id);
    return r ? { avg: r._avg.rating ?? 0, count: r._count } : undefined;
  };
  const cats = Array.from(new Map(listings.filter((l) => l.category).map((l) => [l.category!.id, l.category!])).values()).sort((a, b) => a.order - b.order);
  const bestSellers = f.theme ? [...listings].filter((l) => l._count.orders > 0).sort((a, b) => b._count.orders - a._count.orders).slice(0, 4) : [];
  const accent = f.theme ? store.accentColor : undefined;
  const card = (l: (typeof listings)[number]) => (
    <ProductCard key={l.id} href={`${base}/p/${l.id}`} id={l.id} title={l.title} platform={l.platform} price={l.price} imageAt={l.imageAt} stock={l._count.credentials} accent={accent} rating={ratingOf(l.id)} />
  );
  const pill = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${on ? 'bg-store border-transparent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;
  const link = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, cat, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `${base || '/'}${s ? `?${s}` : ''}`;
  };

  return (
    <>
      {f.fullStorefront ? (
        <section className="relative overflow-hidden border-b border-line">
          <div aria-hidden="true" className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(700px circle at 15% 0%, ${accent ?? '#7C3AED'}66, transparent 60%)` }} />
          <div className="container-x relative py-12 sm:py-16">
            <h1 className="max-w-2xl font-display text-[clamp(30px,5vw,52px)] font-bold leading-tight text-white">
              {(f.theme && store.tagline) || `Welcome to ${store.name}`}
            </h1>
            {store.bio && <p className="mt-3 max-w-xl text-soft">{store.bio}</p>}
            <div className="mt-6 flex flex-wrap gap-3 text-sm">
              <span className="badge bg-white/10 px-3 py-1.5 text-white">⚡ Instant delivery from your wallet</span>
              {f.referrals && store.referralPercent > 0 && (
                <span className="badge bg-white/10 px-3 py-1.5 text-white">🎁 Invite friends, earn {store.referralPercent}% of their first top-up</span>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="container-x pt-10">
          <h1 className="font-display text-3xl font-bold text-white">{store.name}</h1>
          {store.bio && <p className="mt-2 max-w-2xl text-muted">{store.bio}</p>}
        </section>
      )}

      <div className="container-x space-y-8 py-8">
        {bestSellers.length > 0 && !q && !cat && (
          <section>
            <h2 className="mb-4 font-display text-xl font-bold text-white">🔥 Best sellers</h2>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{bestSellers.map(card)}</div>
          </section>
        )}

        {f.fullStorefront && (
          <div className="flex flex-wrap items-center gap-3">
            <form role="search" className="w-full sm:w-72">
              {cat && <input type="hidden" name="cat" value={cat} />}
              <label htmlFor="store-q" className="sr-only">Search products</label>
              <input id="store-q" name="q" defaultValue={q} placeholder="Search products…" className="input" />
            </form>
            {cats.length > 0 && (
              <div className="fade-x flex gap-2 overflow-x-auto pb-1">
                <Link href={link({ cat: undefined })} className={pill(!cat)}>All</Link>
                {cats.map((c) => (
                  <Link key={c.id} href={link({ cat: c.id })} className={pill(cat === c.id)}><CategoryIcon id={c.id} iconAt={c.iconAt} emoji={c.emoji} size={18} className="mr-1.5 align-[-3px]" />{c.name}</Link>
                ))}
              </div>
            )}
          </div>
        )}

        <section>
          {f.fullStorefront && !q && !cat && <h2 className="mb-4 font-display text-xl font-bold text-white">All products</h2>}
          {listings.length ? (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{listings.map(card)}</div>
          ) : (
            <p className="card p-10 text-center text-muted">{q || cat ? 'No products match.' : 'No products yet. Check back soon.'}</p>
          )}
        </section>
      </div>
    </>
  );
}
