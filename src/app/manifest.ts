import type { MetadataRoute } from 'next';
import { getSettings } from '@/lib/settings';

/** Lets people add the site to their phone home screen as an app. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const s = await getSettings();
  return {
    name: s.name,
    short_name: s.name.length > 12 ? 'Resellers' : s.name,
    description: s.tagline,
    id: '/',
    start_url: '/?source=app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0B1020',
    theme_color: '#0B1020',
    categories: ['shopping', 'business'],
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Marketplace', url: '/marketplace', icons: [{ src: '/brand/icon-192.png', sizes: '192x192' }] },
      { name: 'My dashboard', url: '/dashboard', icons: [{ src: '/brand/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
