import { prisma } from './db';
import { later, notifyCustomer } from './push';
import { naira } from './format';
import { livePrice } from './deal';

/**
 * ❤️ Tell everyone who saved these products that the price went down (a lower price or a new flash deal).
 * `before` is each product's price before the change; only real drops send an alert.
 */
export function alertSaved(before: { id: string; price: number }[], why: 'deal' | 'price') {
  if (!before.length) return;
  later(async () => {
    const listings = await prisma.listing.findMany({
      where: { id: { in: before.map((b) => b.id) }, active: true, hiddenByAdmin: false },
      select: { id: true, title: true, price: true, dealPercent: true, dealEndsAt: true, supplier: true, supplierCost: true, store: { select: { slug: true } } },
    });
    for (const l of listings) {
      const was = before.find((b) => b.id === l.id)!.price;
      const now = livePrice(l);
      if (now >= was) continue;
      const fans = await prisma.wishlist.findMany({ where: { listingId: l.id }, select: { customerId: true }, take: 500 });
      for (const f of fans) {
        notifyCustomer(f.customerId, {
          title: why === 'deal' ? `🔥 Flash deal on something you saved` : `📉 Price drop on something you saved`,
          body: `${l.title}: now ${naira(now)} (was ${naira(was)}). Grab it before it’s gone.`,
          url: `/p/${l.id}`,
          tag: `saved-${l.id}`,
        });
      }
    }
  });
}
