import type { MetadataRoute } from 'next';

const site = (process.env.SITE_URL ?? 'https://resellersmarketplace.store').replace(/\/$/, '');

/** Tells Google what to read (shop pages) and what to skip (dashboards, checkout, accounts). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/dashboard', '/reseller', '/api/', '/login/verify', '/s/*/account', '/s/*/checkout', '/s/*/login', '/s/*/signup'],
      },
    ],
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
