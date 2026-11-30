import { cache } from 'react';
import { headers } from 'next/headers';
import { prisma } from './db';

/** Custom-domain visits are rewritten by middleware to /s/_d_<host>/… */
export const DOMAIN_PREFIX = '_d_';

/** Finds the store for the [slug] route segment (a slug, or a rewritten custom domain). */
export const storeFromParam = cache(async (param: string) => {
  const v = decodeURIComponent(param).toLowerCase();
  if (v.startsWith(DOMAIN_PREFIX)) {
    const host = v.slice(DOMAIN_PREFIX.length).replace(/^www\./, '');
    return prisma.store.findUnique({ where: { customDomain: host } });
  }
  return prisma.store.findUnique({ where: { slug: v } });
});

/** Path prefix for links inside a store: "" on the store's own domain, "/s/<slug>" on the main site. */
export async function storeBase(store: { slug: string; customDomain: string | null }) {
  const h = await headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').toLowerCase().split(':')[0]!.replace(/^www\./, '');
  return store.customDomain && host === store.customDomain ? '' : `/s/${store.slug}`;
}

/** Public link to a store, for dashboards and the marketplace. */
export function storeHref(store: { slug: string }) {
  return `/s/${store.slug}`;
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
}

const RESERVED = new Set(['admin', 'api', 'dashboard', 'login', 'signup', 'marketplace', 's', 'new', 'store', 'support']);

/** A free slug based on the store name (adds -2, -3… if taken). */
export async function uniqueSlug(name: string) {
  const base = slugify(name) || 'store';
  let slug = RESERVED.has(base) ? `${base}-shop` : base;
  for (let i = 2; await prisma.store.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  return slug;
}

/** Cleans a domain the seller or admin typed: "https://www.MyShop.com/" → "myshop.com" */
export function cleanDomain(raw: string) {
  const v = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) && v.length <= 100 ? v : null;
}
