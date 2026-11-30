import type { Prisma } from '@prisma/client';
import { prisma } from './db';
import { UNRESOLVED } from './problems';

const include = {
  customer: { select: { name: true, email: true, resellerId: true } },
  store: { select: { name: true, slug: true } },
  order: { select: { amount: true, createdAt: true, listingId: true, listing: { select: { title: true } }, credential: { select: { login: true, secretEnc: true } } } },
} satisfies Prisma.OrderProblemInclude;

/** Unresolved and recent resolved reports, plus how many logs are left for each product. */
export async function loadProblems(where: Prisma.OrderProblemWhereInput, escalatedFirst = false) {
  const [open, done] = await Promise.all([
    prisma.orderProblem.findMany({ where: { ...where, status: { in: UNRESOLVED } }, include, orderBy: { createdAt: 'asc' }, take: 200 }),
    prisma.orderProblem.findMany({ where: { ...where, status: { notIn: UNRESOLVED } }, include, orderBy: { resolvedAt: 'desc' }, take: 30 }),
  ]);
  if (escalatedFirst) open.sort((a, b) => Number(b.status === 'ESCALATED') - Number(a.status === 'ESCALATED'));
  const listingIds = [...new Set(open.map((p) => p.order.listingId))];
  const counts = listingIds.length
    ? await prisma.credential.groupBy({ by: ['listingId'], where: { listingId: { in: listingIds }, status: 'AVAILABLE' }, _count: { _all: true } })
    : [];
  const stock = new Map(counts.map((c) => [c.listingId, c._count._all]));
  return { open, done, stockOf: (listingId: string) => stock.get(listingId) ?? 0 };
}
