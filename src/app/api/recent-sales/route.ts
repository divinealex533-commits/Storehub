import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/db';
import { publicListingWhere } from '@/lib/marketplace';

/**
 * 🟢 Real recent purchases for the "someone just bought…" popup. No buyer names or details,
 * only the product and when. Nothing is ever made up: no sales means an empty list.
 */
const recent = unstable_cache(
  async (storeId: string) => {
    const orders = await prisma.order.findMany({
      where: {
        createdAt: { gt: new Date(Date.now() - 48 * 3_600_000) },
        listing: publicListingWhere(),
        ...(storeId ? { storeId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: { customerId: true, listingId: true, createdAt: true, listing: { select: { title: true, platform: true } }, store: { select: { slug: true } } },
    });
    // One entry per purchase (a purchase of 5 logs is 5 orders made at the same moment)
    const byKey = new Map<string, { id: string; title: string; platform: string; at: number; slug: string; qty: number }>();
    for (const o of orders) {
      const key = `${o.customerId}:${o.listingId}:${Math.floor(o.createdAt.getTime() / 60_000)}`;
      const have = byKey.get(key);
      if (have) have.qty++;
      else byKey.set(key, { id: o.listingId, title: o.listing.title, platform: o.listing.platform, at: o.createdAt.getTime(), slug: o.store.slug, qty: 1 });
    }
    const out = [...byKey.values()].slice(0, 10);
    return out;
  },
  ['recent-sales'],
  { revalidate: 60 },
);

export async function GET(req: Request) {
  const store = new URL(req.url).searchParams.get('store') ?? '';
  const items = await recent(/^[a-z0-9]{10,40}$/i.test(store) ? store : '').catch(() => []);
  return Response.json({ items }, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } });
}
