import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { publicListingWhere } from '@/lib/marketplace';
import { apiOk, resellerAuth } from '@/lib/resellerApi';

export const dynamic = 'force-dynamic';

/** GET /api/v1/categories — categories with how many live products each has. */
export async function GET(req: NextRequest) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  const cats = await prisma.category.findMany({
    orderBy: [{ order: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { listings: { where: publicListingWhere() } } } },
  });
  return apiOk({ categories: cats.map((c) => ({ id: c.id, name: c.name, emoji: c.emoji, icon: c.iconAt ? `${process.env.SITE_URL ?? ''}/api/categories/${c.id}/icon?v=${c.iconAt.getTime()}` : null, products: c._count.listings })) });
}
