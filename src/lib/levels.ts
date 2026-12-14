/**
 * 🏅 Seller levels, earned from real sales (refunded orders don't count) and buyer ratings.
 * Higher levels are shown first on the marketplace.
 */
export const LEVELS = [
  null,
  { name: 'Bronze', emoji: '🥉', sold: 20, rating: 3.5, cls: 'bg-[#3B2A1A] text-[#E0A66B]' },
  { name: 'Silver', emoji: '🥈', sold: 100, rating: 4.0, cls: 'bg-[#262B36] text-[#D4DAE4]' },
  { name: 'Gold', emoji: '🥇', sold: 500, rating: 4.5, cls: 'bg-[#3A2F0A] text-[#F5C542]' },
] as const;

export type Level = NonNullable<(typeof LEVELS)[number]>;

export const levelInfo = (n: number | null | undefined): Level | null => LEVELS[Math.max(0, Math.min(3, n ?? 0))] ?? null;

