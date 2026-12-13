import { dealOf, livePrice } from './deal';

/** Price + deal props for <ProductCard/>: `{...cardPrice(listing)}` */
export function cardPrice(l: { price: number; dealPercent: number; dealEndsAt: Date | null; supplier?: string | null; supplierCost?: number }) {
  const d = dealOf(l);
  return { price: livePrice(l), deal: d ? { ...d, was: l.price } : null };
}
