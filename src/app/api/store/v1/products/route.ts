import { NextResponse, type NextRequest } from 'next/server';
import { stockOf } from '@/lib/stock';
import { prisma } from '@/lib/db';
import { apiAuth, toNaira } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await apiAuth(req);
  if ('error' in auth) return auth.error;
  const listings = await prisma.listing.findMany({
    where: { storeId: auth.store.id, active: true, hiddenByAdmin: false },
    include: { category: { select: { name: true } }, _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({
    products: listings.map((l) => ({
      id: l.id,
      title: l.title,
      platform: l.platform,
      category: l.category?.name ?? null,
      description: l.description,
      price: toNaira(l.price),
      stock: stockOf(l),
    })),
  });
}
