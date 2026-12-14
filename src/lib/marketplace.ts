import type { Prisma } from '@prisma/client';

/** Products that can be shown publicly: active, not hidden, in a live store. */
export function publicListingWhere(extra: Prisma.ListingWhereInput = {}): Prisma.ListingWhereInput {
  return {
    active: true,
    hiddenByAdmin: false,
    store: { activeUntil: { gt: new Date() }, suspended: false, reportBlocked: false, plan: { not: null }, owner: { banned: false } },
    ...extra,
  };
}

export const listingCardInclude = {
  store: { select: { name: true, slug: true, plan: true, featured: true, verified: true, level: true } },
  category: { select: { name: true, emoji: true } },
  _count: { select: { credentials: { where: { status: 'AVAILABLE' as const } } } },
} satisfies Prisma.ListingInclude;

export type ListingCardData = Prisma.ListingGetPayload<{ include: typeof listingCardInclude }>;
