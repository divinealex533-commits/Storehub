import type { MetadataRoute } from 'next';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';

const site = (process.env.SITE_URL ?? 'https://resellersmarketplace.store').replace(/\/$/, '');

export const revalidate = 3600;

/** Every page Google should know about: main pages, live stores and their products. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${site}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${site}/marketplace`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${site}/signup`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${site}/api-signup`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${site}/developers`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${site}/terms`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${site}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${site}/refunds`, changeFrequency: 'yearly', priority: 0.2 },
  ];
  try {
    const live: Prisma.StoreWhereInput = { plan: { not: null }, activeUntil: { gt: now }, suspended: false, reportBlocked: false };
    const [stores, listings] = await Promise.all([
      prisma.store.findMany({ where: live, select: { slug: true }, take: 2000 }),
      prisma.listing.findMany({
        where: { active: true, hiddenByAdmin: false, store: live },
        select: { id: true, createdAt: true, store: { select: { slug: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20000,
      }),
    ]);
    for (const s of stores) pages.push({ url: `${site}/s/${s.slug}`, changeFrequency: 'daily', priority: 0.8 });
    for (const l of listings) pages.push({ url: `${site}/s/${l.store.slug}/p/${l.id}`, lastModified: l.createdAt, changeFrequency: 'daily', priority: 0.7 });
  } catch {
    // Database unavailable: still serve the main pages.
  }
  return pages;
}
