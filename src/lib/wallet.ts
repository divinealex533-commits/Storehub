import type { Prisma } from '@prisma/client';
import { prisma } from './db';

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * One wallet for a buyer across every store: accounts made from a main-site buyer account
 * (walletOwnerId) spend from and get refunds into that main account's balance.
 */
export async function walletIdOf(db: Db, customerId: string) {
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { walletOwnerId: true } });
  return c?.walletOwnerId ?? customerId;
}

export async function walletBalance(customerId: string) {
  const id = await walletIdOf(prisma, customerId);
  return (await prisma.customer.findUnique({ where: { id }, select: { balance: true } }))?.balance ?? 0;
}

/** Every account that shares this customer's wallet (for wallet history). */
export async function walletMembers(customerId: string) {
  const owner = await walletIdOf(prisma, customerId);
  const linked = await prisma.customer.findMany({ where: { walletOwnerId: owner }, select: { id: true } });
  return [owner, ...linked.map((c) => c.id)];
}
