import { prisma } from '@/lib/db';
import { features } from '@/lib/plans';
import { stockOf } from '@/lib/stock';
import { cardPrice } from '@/lib/cardPrice';
import { storeHref } from '@/lib/store';
import ProductCard from './ProductCard';

/** "🔥 Deals ending soon": running flash deals from live stores, soonest first. Hidden when there are none. */
export default async function DealsStrip({ title = 'Deals ending soon', limit = 8, bare = false }: { title?: string; limit?: number; bare?: boolean }) {
  const now = new Date();
  const listings = await prisma.listing.findMany({
    where: { active: true, hiddenByAdmin: false, dealPercent: { gt: 0 }, dealEndsAt: { gt: now }, store: { activeUntil: { gt: now }, suspended: false, reportBlocked: false } },
    orderBy: { dealEndsAt: 'asc' },
    take: limit * 3,
    include: { store: true, _count: { select: { credentials: { where: { status: 'AVAILABLE' } }, orders: true } } },
  });
  const live = listings.filter((l) => features(l.store).live && stockOf(l) > 0).slice(0, limit);
  if (!live.length) return null;
  return (
    <section className={bare ? '' : 'container-x py-10'} aria-labelledby="deals">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="eyebrow text-[#FB923C]">Flash deals</p>
          <h2 id="deals" className="h-section mt-2">🔥 {title}</h2>
          <p className="mt-1 text-soft">Limited-time prices. When the timer hits zero, the price goes back up.</p>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {live.map((l) => (
          <ProductCard
            key={l.id}
            href={`${storeHref(l.store)}/p/${l.id}`}
            id={l.id}
            title={l.title}
            platform={l.platform}
            {...cardPrice(l)}
            imageAt={l.imageAt}
            categoryId={l.categoryId}
            stock={stockOf(l)}
            sold={l._count.orders}
            storeName={l.store.name}
            pro={l.store.plan === 'PRO'} verified={l.store.verified} level={l.store.level}
          />
        ))}
      </div>
    </section>
  );
}
