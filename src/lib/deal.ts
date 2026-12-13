/** A flash deal that is running right now, or null. */
export type Deal = { percent: number; endsAt: Date };

export function dealOf(l: { dealPercent: number; dealEndsAt: Date | null }, now = new Date()): Deal | null {
  return l.dealPercent > 0 && l.dealEndsAt && l.dealEndsAt > now ? { percent: l.dealPercent, endsAt: l.dealEndsAt } : null;
}

/**
 * The price a buyer pays now (kobo). For supplier products the deal never goes below what the
 * supplier charges, so a deal can't lose money.
 */
export function livePrice(l: { price: number; dealPercent: number; dealEndsAt: Date | null; supplier?: string | null; supplierCost?: number }) {
  const d = dealOf(l);
  if (!d) return l.price;
  const p = Math.round((l.price * (100 - d.percent)) / 100 / 100) * 100;
  return l.supplier ? Math.max(p, (l.supplierCost ?? 0) + 10_000) : Math.max(100, p);
}
