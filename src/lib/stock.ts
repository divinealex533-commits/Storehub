/** Stock to show for a product: its own logs, plus the supplier's stock for imported products. */
export function stockOf(l: { supplier?: string | null; supplierStock?: number; _count: { credentials: number } }) {
  return l._count.credentials + (l.supplier ? (l.supplierStock ?? 0) : 0);
}
