import type { Plan } from '@prisma/client';

/** Plan details. Prices (naira) can be changed in Admin → Settings; these are the defaults. */
export const PLANS: Record<Plan, { name: string; period: string; days: number; defaultPrice: number; blurb: string; features: string[] }> = {
  STARTER: {
    name: 'Monthly',
    period: '1 month',
    days: 30,
    defaultPrice: 15_000,
    blurb: 'Your own store with everything you need to start selling.',
    features: [
      'Your own store website: clean, simple design (or your own domain)',
      'Seller dashboard',
      'Add logs pool & manage logs pool',
      'Listings pool with categories',
      'Users pool (your customers)',
      'Online checkout: Flutterwave & Paystack',
      'Earnings balance & withdrawals',
      'Sellers chat',
    ],
  },
  STANDARD: {
    name: '3 Months',
    period: '3 months',
    days: 90,
    defaultPrice: 40_000,
    blurb: 'An upgraded store website with wallets, referrals and an app-style phone menu.',
    features: [
      'Everything in Monthly',
      'Upgraded store website: live stats, categories, sorting, new arrivals, reviews & FAQ',
      'App-style menu for phone shoppers, wallet balance in the header',
      '“More from this store” on every product',
      'Customer wallets: top up once, buy in one tap',
      'Referral system: customers earn for inviting friends',
      'Credit or adjust customer wallets',
    ],
  },
  PRO: {
    name: 'Yearly',
    period: '1 year',
    days: 365,
    defaultPrice: 120_000,
    blurb: 'A premium branded website in your colours, with every feature on the site.',
    features: [
      'Everything in 3 Months',
      'Premium branded website: your logo, brand colour & headline',
      '3 website styles to choose from: Aurora, Neon or Glass',
      'Live sales ticker, best-seller rankings & category tiles',
      'Scrolling announcement bar and no “Powered by” in your footer',
      'Coupon codes',
      'Sales analytics',
      'Reseller API for your customers',
      'Featured placement on the main marketplace',
      'Pro badge on your store',
    ],
  },
};

export const PLAN_ORDER: Plan[] = ['STARTER', 'STANDARD', 'PRO'];

const RANK: Record<Plan, number> = { STARTER: 1, STANDARD: 2, PRO: 3 };

/** true when the store's plan includes everything from `min` up. */
export function hasPlan(plan: Plan | null | undefined, min: Plan) {
  return Boolean(plan) && RANK[plan!] >= RANK[min];
}

export type StoreState = { plan: Plan | null; activeUntil: Date | null; suspended: boolean; reportBlocked?: boolean };

export function isLive(s: StoreState) {
  return Boolean(s.plan && s.activeUntil && s.activeUntil > new Date() && !s.suspended && !s.reportBlocked);
}

export function daysLeft(until: Date | null) {
  if (!until) return 0;
  return Math.max(0, Math.ceil((until.getTime() - Date.now()) / 86_400_000));
}

/** Features available right now: nothing when the store has expired. */
export function features(s: StoreState) {
  const live = isLive(s);
  return {
    live,
    wallet: live && hasPlan(s.plan, 'STANDARD'),
    referrals: live && hasPlan(s.plan, 'STANDARD'),
    fullStorefront: live && hasPlan(s.plan, 'STANDARD'),
    theme: live && hasPlan(s.plan, 'PRO'),
    coupons: live && hasPlan(s.plan, 'PRO'),
    analytics: live && hasPlan(s.plan, 'PRO'),
    api: live && hasPlan(s.plan, 'PRO'),
  };
}
