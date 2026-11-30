import { prisma } from './db';

/** Records something that happened, for the admin's activity log. Never throws. */
export async function logActivity(a: { storeId?: string | null; actor: 'admin' | 'seller' | 'customer' | 'system'; actorName?: string; action: string; detail: string }) {
  try {
    await prisma.activity.create({
      data: { storeId: a.storeId ?? null, actor: a.actor, actorName: (a.actorName ?? '').slice(0, 80), action: a.action, detail: a.detail.slice(0, 300) },
    });
  } catch {
    // logging must never break the action itself
  }
}
