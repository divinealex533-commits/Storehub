import { prisma } from './db';
import { features } from './plans';
import { getCustomer } from './customerAuth';

/** The site's own (admin's) store: where buyers who sign up on the main site have their account. */
export async function buyerStore() {
  const s = await prisma.store.findFirst({
    where: { owner: { role: 'ADMIN' } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, slug: true, plan: true, activeUntil: true, suspended: true, reportBlocked: true },
  });
  return s && features(s).live ? s : null;
}

/** The buyer logged in on the main site (via the site's own store), if any. */
export async function mainSiteBuyer() {
  const shop = await buyerStore();
  if (!shop) return null;
  const customer = await getCustomer(shop.id);
  return customer ? { customer, shop, base: `/s/${shop.slug}` } : null;
}
