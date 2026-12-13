import type { NextRequest } from 'next/server';
import { dealOf, livePrice } from '@/lib/deal';
import { stockOf } from '@/lib/stock';
import { prisma } from '@/lib/db';
import { publicListingWhere } from '@/lib/marketplace';
import { apiError, apiOk, ngn, resellerAuth } from '@/lib/resellerApi';

export const dynamic = 'force-dynamic';

/** GET /api/v1/products/:id — one product, with up to 20 public previews. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  const { id } = await params;
  const l = await prisma.listing.findFirst({
    where: publicListingWhere({ id }),
    include: { store: { select: { name: true, slug: true } }, category: { select: { id: true, name: true } }, _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } },
  });
  if (!l) return apiError(404, 'not_found', 'Product not found or not available.');
  const previews = await prisma.credential.findMany({ where: { listingId: l.id, status: 'AVAILABLE', previewUrl: { not: null } }, select: { previewUrl: true }, orderBy: { createdAt: 'asc' }, take: 20 });
  return apiOk({
    product: {
      id: l.id,
      title: l.title,
      platform: l.platform,
      description: l.description,
      category: l.category,
      store: l.store,
      price: ngn(livePrice(l)),
      ...(dealOf(l) ? { regular_price: ngn(l.price), deal_ends_at: dealOf(l)!.endsAt.toISOString() } : {}),
      currency: 'NGN',
      stock: stockOf(l),
      previews: previews.map((p) => p.previewUrl),
    },
  });
}
