import type { Plan } from '@prisma/client';
import { prisma } from './db';

const DAY = 86_400_000;

/** Opens or extends a store's plan. Time is added on top of any time still left. Returns the new end date. */
export async function extendStore(storeId: string, plan: Plan, days: number) {
  const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
  const now = new Date();
  const start = store.activeUntil && store.activeUntil > now && !store.suspended ? store.activeUntil : now;
  const end = new Date(start.getTime() + days * DAY);
  await prisma.store.update({ where: { id: storeId }, data: { plan, activeUntil: end } });
  return { start, end };
}
