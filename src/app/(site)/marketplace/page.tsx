import Link from 'next/link';
import { cardPrice } from '@/lib/cardPrice';
import DealsStrip from '@/components/DealsStrip';
import OurPlatforms from '@/components/OurPlatforms';
import { getSettings } from '@/lib/settings';
import { stockOf } from '@/lib/stock';
import CategoryIcon from '@/components/CategoryIcon';
import { prisma } from '@/lib/db';
import { listingCardInclude, publicListingWhere } from '@/lib/marketplace';
import ProductCard from '@/components/ProductCard';

export const metadata = {
  title: 'Marketplace: buy Instagram, TikTok, Facebook & X accounts',
  description: 'Shop hundreds of social media accounts and logs from trusted Nigerian sellers. Pay with Paystack or Flutterwave and get your login instantly.',
  alternates: { canonical: '/marketplace' },
};
export const dynamic = 'force-dynamic';

const PAGE = 24;

export default async function Marketplace({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim();
  const where = publicListingWhere({
    ...(sp.cat ? { categoryId: sp.cat } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { platform: { contains: q, mode: 'insensitive' } }, { store: { name: { contains: q, mode: 'insensitive' } } }] } : {}),
  });
  const [categories, products, total] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    prisma.listing.findMany({
      where,
      include: listingCardInclude,
      // Featured and yearly (Pro) stores show first
      orderBy: [{ store: { featured: 'desc' } }, { store: { level: 'desc' } }, { store: { plan: 'desc' } }, { createdAt: 'desc' }],
      skip: (page - 1) * PAGE,
      take: PAGE,
    }),
    prisma.listing.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, cat: sp.cat, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `/marketplace${s ? `?${s}` : ''}`;
  };
  const pill = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;

  const settings = await getSettings();
  return (
    <div className="container-x space-y-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="h-section">Marketplace</h1>
          <p className="mt-1 text-muted">Products from every store on the site. Tap one to buy from that seller’s store.</p>
        </div>
        <form role="search" className="w-full sm:w-72">
          {sp.cat && <input type="hidden" name="cat" value={sp.cat} />}
          <label htmlFor="q" className="sr-only">Search products</label>
          <input id="q" name="q" defaultValue={q} placeholder="Search products or stores…" className="input" />
        </form>
      </div>
      {!q && !sp.cat && !sp.page && <DealsStrip bare limit={4} />}
      <div className="fade-x flex gap-2 overflow-x-auto pb-1">
        <Link href={qs({ cat: undefined, page: undefined })} className={pill(!sp.cat)}>All</Link>
        {categories.map((c) => (
          <Link key={c.id} href={qs({ cat: c.id, page: undefined })} className={pill(sp.cat === c.id)}>
            <CategoryIcon id={c.id} iconAt={c.iconAt} emoji={c.emoji} size={18} className="mr-1.5 align-[-3px]" />{c.name}
          </Link>
        ))}
      </div>
      {products.length ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {products.map((l) => (
            <ProductCard
              key={l.id}
              href={`/s/${l.store.slug}/p/${l.id}`}
              id={l.id}
              title={l.title}
              platform={l.platform}
              {...cardPrice(l)}
              imageAt={l.imageAt}
              categoryId={l.categoryId}
              stock={stockOf(l)}
              storeName={l.store.name}
              pro={l.store.plan === 'PRO'} verified={l.store.verified} level={l.store.level}
            />
          ))}
        </div>
      ) : (
        <p className="card p-10 text-center text-muted">No products found.</p>
      )}
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link href={qs({ page: String(page + 1) })} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
        </nav>
      )}
      <OurPlatforms numbersUrl={settings.numbersUrl} boostingUrl={settings.boostingUrl} compact />
    </div>
  );
}
