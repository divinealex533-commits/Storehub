import { after } from 'next/server';
import { prisma } from './db';
import { notifyStoreOwner } from './push';

import { LEVELS, levelInfo } from './levels';

export { LEVELS, levelInfo } from './levels';
export type { Level } from './levels';

/** Ratings only hold a seller back once at least 3 buyers have rated them. */
export function levelFor(sold: number, avg: number | null, ratings: number) {
  for (let n = 3; n >= 1; n--) {
    const l = LEVELS[n]!;
    if (sold >= l.sold && (ratings < 3 || (avg ?? 5) >= l.rating)) return n;
  }
  return 0;
}

/** What the seller still needs for the next level (for their dashboard). */
export function nextLevel(level: number, sold: number) {
  const n = LEVELS[level + 1];
  return n ? { ...n, need: Math.max(0, n.sold - sold) } : null;
}

export async function storeLevelStats(storeId: string) {
  const [sold, r] = await Promise.all([
    prisma.order.count({ where: { storeId, NOT: { problem: { status: 'REFUNDED' } } } }),
    prisma.review.aggregate({ where: { storeId, hidden: false }, _avg: { rating: true }, _count: true }),
  ]);
  return { sold, avg: r._avg.rating, ratings: r._count };
}

export async function refreshLevels() {
  const [sales, ratings, stores] = await Promise.all([
    prisma.order.groupBy({ by: ['storeId'], where: { NOT: { problem: { status: 'REFUNDED' } } }, _count: true }),
    prisma.review.groupBy({ by: ['storeId'], where: { hidden: false }, _avg: { rating: true }, _count: true }),
    prisma.store.findMany({ select: { id: true, level: true } }),
  ]);
  const sold = new Map(sales.map((s) => [s.storeId, s._count]));
  const rate = new Map(ratings.map((r) => [r.storeId, r]));
  for (const s of stores) {
    const r = rate.get(s.id);
    const level = levelFor(sold.get(s.id) ?? 0, r?._avg.rating ?? null, r?._count ?? 0);
    if (level === s.level) continue;
    await prisma.store.update({ where: { id: s.id }, data: { level } });
    const l = levelInfo(level);
    if (l && level > s.level) {
      notifyStoreOwner(s.id, { title: `${l.emoji} You reached ${l.name} level!`, body: `Your store now shows the ${l.name} badge and ranks higher on the marketplace. Keep it up!`, url: '/dashboard', tag: 'level' });
    }
  }
}

let lastRun = 0;
/** After the page is sent, recalculate levels at most once an hour (per server, with a shared lock). */
export function scheduleLevels() {
  if (Date.now() - lastRun < 3_600_000) return;
  lastRun = Date.now();
  try {
    after(async () => {
      try {
        const hour = new Date().toISOString().slice(0, 13);
        const r = await prisma.setting.createMany({ data: [{ key: `levels:${hour}`, value: '1' }], skipDuplicates: true });
        if (r.count === 1) await refreshLevels();
      } catch {
        lastRun = 0;
      }
    });
  } catch {
    // not inside a request
  }
}
