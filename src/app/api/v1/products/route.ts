import type { NextRequest } from 'next/server';
import { dealOf, livePrice } from '@/lib/deal';
import { stockOf } from '@/lib/stock';
import { prisma } from '@/lib/db';
import { publicListingWhere } from '@/lib/marketplace';
import { apiOk, ngn, resellerAuth } from '@/lib/resellerApi';

export const dynamic = 'force-dynamic';

const PAGE = 100;

/** GET /api/v1/products?q=&category=&store=&in_stock=1&page=1 — every product in every live store. */
export async function GET(req: NextRequest) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const q = sp.get('q')?.trim();
  const where = publicListingWhere({
    ...(sp.get('category') ? { categoryId: sp.get('category')! } : {}),
    ...(sp.get('store') ? { store: { slug: sp.get('store')! } } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { platform: { contains: q, mode: 'insensitive' } }] } : {}),
    ...(sp.get('in_stock') === '1' ? { AND: [{ OR: [{ credentials: { some: { status: 'AVAILABLE' } } }, { supplier: { not: null }, supplierStock: { gt: 0 } }] }] } : {}),
  });
  const [rows, total] = await Promise.all([
    prisma.listing.findMany({
      where,
      orderBy: [{ store: { featured: 'desc' } }, { createdAt: 'desc' }],
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { store: { select: { name: true, slug: true } }, category: { select: { id: true, name: true } }, _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } },
    }),
    prisma.listing.count({ where }),
  ]);
  return apiOk({
    page,
    per_page: PAGE,
    total,
    products: rows.map((l) => ({
      id: l.id,
      title: l.title,
      platform: l.platform,
      description: l.description,
      category: l.category ? { id: l.category.id, name: l.category.name } : null,
      store: { name: l.store.name, slug: l.store.slug },
      price: ngn(livePrice(l)),
      ...(dealOf(l) ? { regular_price: ngn(l.price), deal_ends_at: dealOf(l)!.endsAt.toISOString() } : {}),
      currency: 'NGN',
      stock: stockOf(l),
    })),
  });
}
