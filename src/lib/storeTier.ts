import type { Plan } from '@prisma/client';

/**
 * Each plan gets its own store website:
 *  basic   (Monthly)  – a clean, simple shop
 *  plus    (3 Months) – a full storefront: stats, sorting, new arrivals, reviews, wallet, app-style mobile menu
 *  premium (Yearly)   – a branded site: logo, colour, 3 styles, live sales ticker, best sellers, category tiles, reviews wall
 */
export type StoreTier = 'basic' | 'plus' | 'premium';

export function storeTier(plan: Plan | null): StoreTier {
  return plan === 'PRO' ? 'premium' : plan === 'STANDARD' ? 'plus' : 'basic';
}

export const THEME_STYLES = {
  aurora: { name: 'Aurora', hint: 'Soft glowing colour behind everything' },
  neon: { name: 'Neon', hint: 'Bright glowing edges on a tech grid' },
  glass: { name: 'Glass', hint: 'Frosted glass cards over colour orbs' },
} as const;

export type ThemeStyle = keyof typeof THEME_STYLES;

export const themeStyleOf = (s: string): ThemeStyle => (s in THEME_STYLES ? (s as ThemeStyle) : 'aurora');

/** The store's colour: Yearly stores choose it, other plans use the site's purple. */
export const DEFAULT_STORE_ACCENT = '#7C3AED';

export const SORTS = {
  new: 'Newest',
  popular: 'Best selling',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
} as const;
export type SortKey = keyof typeof SORTS;
