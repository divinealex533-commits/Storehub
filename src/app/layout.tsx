import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { getSettings } from '@/lib/settings';
import WelcomePopup from '@/components/WelcomePopup';
import InstallApp from '@/components/InstallApp';

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  const description = s.tagline || 'Buy Instagram, TikTok, Facebook, Twitter (X) and other social media accounts in Nigeria with instant delivery, or open your own logs store.';
  return {
    title: { default: `${s.name}: Buy social media accounts & logs in Nigeria`, template: `%s · ${s.name}` },
    description,
    applicationName: s.name,
    keywords: ['buy Instagram account Nigeria', 'buy TikTok account', 'buy Facebook account', 'buy Twitter account', 'social media logs', 'aged accounts', 'logs store Nigeria', 'reseller marketplace', 'Resellers Marketplace'],
    ...(process.env.SITE_URL ? { metadataBase: new URL(process.env.SITE_URL) } : { metadataBase: new URL('https://resellersmarketplace.store') }),
    openGraph: { type: 'website', siteName: s.name, title: s.name, description, locale: 'en_NG', images: [{ url: '/brand/logo-tagline.png', width: 729, height: 240, alt: s.name }] },
    twitter: { card: 'summary_large_image', title: s.name, description, images: ['/brand/logo-tagline.png'] },
    appleWebApp: { capable: true, title: s.name, statusBarStyle: 'black-translucent' },
    formatDetection: { telephone: false },
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
  };
}

export const viewport: Viewport = { themeColor: '#0B1020' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const s = await getSettings();
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" />
      </head>
      <body className="font-sans">
        {children}
        <WelcomePopup channel={s.whatsappChannel} siteName={s.name} />
        <InstallApp mainDomain={(process.env.MAIN_DOMAIN ?? '').toLowerCase().replace(/^www\./, '')} siteName={s.name} />
      </body>
    </html>
  );
}
