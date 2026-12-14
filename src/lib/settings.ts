import { unstable_cache } from 'next/cache';
import type { Plan } from '@prisma/client';
import { prisma } from './db';
import { PLANS } from './plans';

export type SiteSettings = {
  name: string;
  tagline: string;
  /** Admin's WhatsApp number (e.g. 2348012345678). Sellers message it for domains and help. */
  whatsapp: string;
  telegram: string;
  /** Link to the site's WhatsApp channel (shown in the footer) */
  whatsappChannel: string;
  /** Sister sites shown in “Explore our other platforms” (empty = hidden) */
  numbersUrl: string;
  boostingUrl: string;
  supportEmail: string;
  announcement: string;
  /** Plan prices in naira */
  prices: Record<Plan, number>;
  /** The site's cut of every item sold in a seller's store (percent) */
  commissionPercent: number;
  /** Cashback buyers get back into their wallet on every purchase (percent, paid from your commission; 0 = off) */
  cashbackPercent: number;
  /** Customer reports before a store is paused until it pays the report fee (0 = never) */
  reportLimit: number;
  /** The report fee in naira */
  reportFee: number;
  /** Which online checkouts customers can use (each also needs its secret key set) */
  flutterwave: boolean;
  paystack: boolean;
  /** Smallest withdrawal a seller can request, in naira */
  minWithdrawal: number;
  /** How long after buying a customer can report a bad log (hours) */
  problemWindowHours: number;
  /** Your profit on each supplier (YoungPG) product, in naira added to their price */
  supplierMarkup: number;
  /** Warn the admin when the YoungPG wallet drops below this (naira) */
  supplierLowBalance: number;
  /** How long a seller has to replace or refund before the buyer can ask the admin (hours) */
  sellerReplyHours: number;
};

export const DEFAULT_SETTINGS: SiteSettings = {
  name: process.env.SITE_NAME || 'Resellers Marketplace',
  tagline: 'Open your own logs store in minutes.',
  whatsapp: '09035206681',
  telegram: '',
  whatsappChannel: 'https://whatsapp.com/channel/0029VbE1thrJUM2fmdHs7P0z',
  numbersUrl: 'https://www.deedeeverify.co',
  boostingUrl: 'https://www.elmaboost.space',
  supportEmail: '',
  announcement: '',
  prices: { STARTER: PLANS.STARTER.defaultPrice, STANDARD: PLANS.STANDARD.defaultPrice, PRO: PLANS.PRO.defaultPrice },
  commissionPercent: 10,
  cashbackPercent: 1,
  reportLimit: 10,
  reportFee: 5_000,
  flutterwave: true,
  paystack: true,
  minWithdrawal: 1_000,
  problemWindowHours: 24,
  supplierMarkup: 2_500,
  supplierLowBalance: 20_000,
  sellerReplyHours: 24,
};

/** Cached; saving in Admin → Settings refreshes it immediately (tag "settings"). */
export const getSettings = unstable_cache(
  async (): Promise<SiteSettings> => {
    try {
      const row = await prisma.setting.findUnique({ where: { key: 'site' } });
      if (!row) return DEFAULT_SETTINGS;
      const saved = JSON.parse(row.value) as Partial<SiteSettings>;
      return { ...DEFAULT_SETTINGS, ...saved, prices: { ...DEFAULT_SETTINGS.prices, ...(saved.prices ?? {}) } };
    } catch {
      return DEFAULT_SETTINGS;
    }
  },
  ['site-settings'],
  { tags: ['settings'], revalidate: 300 },
);

/** wa.me link with an optional pre-filled message */
export function whatsappLink(number: string, text?: string) {
  const n = number.replace(/\D/g, '');
  if (!n) return null;
  const intl = n.length === 11 && n.startsWith('0') ? '234' + n.slice(1) : n;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function telegramLink(handle: string) {
  const h = handle.trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '');
  return h ? `https://t.me/${h}` : null;
}
