import type { ProblemStatus } from '@prisma/client';
import { walletIdOf } from './wallet';
import { notifyAdmins, notifyCustomer, notifyStoreOwner } from './push';
import { prisma } from './db';
import { BuyError, releaseExpiredCheckouts, takeCredentials } from './purchase';
import { ensureSupplierStock } from './supplier';
import { getSettings } from './settings';

/**
 * Bad log reports ("problems").
 * A buyer reports a log that doesn't work → the seller replaces it (a fresh log from the same product)
 * or refunds it (to the buyer's wallet). If the seller declines or doesn't answer in time,
 * the buyer can ask the admin, who decides.
 */

/** Still waiting for someone to act. */
export const UNRESOLVED: ProblemStatus[] = ['OPEN', 'DECLINED', 'ESCALATED'];

export const PROBLEM_REASONS = ['Wrong password', 'Account locked or disabled', 'Needs a code I don’t have', 'Wrong item', 'Other'] as const;

export const PROBLEM_LABEL: Record<ProblemStatus, [string, string]> = {
  OPEN: ['Waiting for seller', 'bg-[#3D2E0A] text-warn'],
  DECLINED: ['Seller declined', 'bg-[#3A1520] text-danger'],
  ESCALATED: ['Admin is reviewing', 'bg-[#10294A] text-[#7DB8FF]'],
  REPLACED: ['Replaced', 'bg-[#0F3B2C] text-success'],
  REFUNDED: ['Refunded', 'bg-[#0F3B2C] text-success'],
  CLOSED: ['Closed', 'bg-line text-soft'],
};

/** Can this order still be reported? */
export async function reportDeadline(orderCreatedAt: Date) {
  const { problemWindowHours } = await getSettings();
  return new Date(orderCreatedAt.getTime() + problemWindowHours * 3_600_000);
}

export async function openProblem(opts: { customerId: string; storeId: string; orderId: string; reason: string; details: string }) {
  const order = await prisma.order.findFirst({ where: { id: opts.orderId, customerId: opts.customerId, storeId: opts.storeId }, include: { problem: { select: { id: true } } } });
  if (!order) return { error: 'Order not found.' };
  if (order.problem) return { error: 'You already reported this order.' };
  const { problemWindowHours, sellerReplyHours } = await getSettings();
  if (Date.now() > order.createdAt.getTime() + problemWindowHours * 3_600_000) {
    return { error: `Logs can only be reported within ${problemWindowHours} hours of buying. Contact the seller directly.` };
  }
  try {
    const p = await prisma.orderProblem.create({
      data: {
        storeId: opts.storeId,
        orderId: order.id,
        customerId: opts.customerId,
        reason: opts.reason.slice(0, 60),
        details: opts.details.slice(0, 1000),
        dueAt: new Date(Date.now() + sellerReplyHours * 3_600_000),
      },
    });
    notifyStoreOwner(opts.storeId, { title: '⚠️ Bad log reported', body: `A buyer reported an order (${opts.reason.slice(0, 60)}). Reply within ${sellerReplyHours} hours.`, url: '/dashboard/problems', tag: 'problem' });
    return { ok: true as const, problem: p, sellerReplyHours };
  } catch {
    return { error: 'You already reported this order.' };
  }
}

/** Gives the buyer a fresh log from the same product. storeId limits it to that seller's own reports. */
/** Tells the buyer (if they turned on notifications) what happened to their report. */
function tellBuyer(customerId: string, title: string, body: string) {
  notifyCustomer(customerId, { title, body, url: '/account?tab=orders', tag: 'problem' });
}

export async function replaceProblem(problemId: string, by: 'seller' | 'admin', storeId?: string) {
  const p0 = await prisma.orderProblem.findFirst({ where: { id: problemId, ...(storeId ? { storeId } : {}) }, select: { storeId: true } });
  if (!p0) throw new BuyError('Report not found.');
  await releaseExpiredCheckouts(p0.storeId);
  const pre = await prisma.orderProblem.findUnique({ where: { id: problemId }, select: { order: { select: { listingId: true } } } });
  // Supplier product: buy one more from the supplier to replace it
  if (pre) await ensureSupplierStock(pre.order.listingId, 1).catch(() => undefined);
  return prisma.$transaction(async (tx) => {
    const p = await tx.orderProblem.findFirst({ where: { id: problemId, status: { in: UNRESOLVED } }, include: { order: { select: { listingId: true } } } });
    if (!p) throw new BuyError('This report is already closed.');
    const claimed = await tx.orderProblem.updateMany({ where: { id: p.id, status: { in: UNRESOLVED } }, data: { status: 'REPLACED', resolvedBy: by, resolvedAt: new Date() } });
    if (!claimed.count) throw new BuyError('This report is already closed.');
    let ids: string[];
    try {
      ids = await takeCredentials(tx, p.order.listingId, 1, 'SOLD', null);
    } catch {
      throw new BuyError('No logs left for this product. Add more logs to replace it, or refund instead.');
    }
    await tx.orderProblem.update({ where: { id: p.id }, data: { replacementId: ids[0]! } });
    return p;
  }).then((p) => {
    tellBuyer(p.customerId, '🔁 Your bad log was replaced', 'A new login is waiting in My orders.');
    return p;
  });
}

/**
 * Refunds the item price to the buyer's wallet (or a reseller's API wallet).
 * The seller gives back what they earned on it and the site gives back its commission.
 */
export async function refundProblem(problemId: string, by: 'seller' | 'admin', storeId?: string) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.orderProblem.findFirst({
      where: { id: problemId, status: { in: UNRESOLVED }, ...(storeId ? { storeId } : {}) },
      include: { order: { include: { listing: { select: { title: true } } } }, customer: { select: { id: true, resellerId: true } }, store: { select: { name: true } } },
    });
    if (!p) throw new BuyError('This report is already closed.');
    const o = p.order;
    // Cashback they already got on this item is kept back, so a refund never pays out twice
    const back = Math.max(0, o.amount - o.cashback);
    const claimed = await tx.orderProblem.updateMany({ where: { id: p.id, status: { in: UNRESOLVED } }, data: { status: 'REFUNDED', refundAmount: back, resolvedBy: by, resolvedAt: new Date() } });
    if (!claimed.count) throw new BuyError('This report is already closed.');
    if (p.customer.resellerId) {
      await tx.user.update({ where: { id: p.customer.resellerId }, data: { balance: { increment: o.amount } } });
      await tx.resellerTx.create({ data: { userId: p.customer.resellerId, type: 'refund', amount: o.amount, description: `Refund: bad log, ${o.listing.title} (${p.store.name})` } });
    } else {
      await tx.customer.update({ where: { id: await walletIdOf(tx, p.customer.id) }, data: { balance: { increment: back } } });
      await tx.walletTx.create({ data: { storeId: p.storeId, customerId: p.customer.id, type: 'REFUND', amount: back, description: `Refund: bad log, ${o.listing.title}${o.cashback ? ' (minus cashback you got)' : ''}` } });
    }
    await tx.store.update({
      where: { id: p.storeId },
      data: { balance: { decrement: o.sellerAmount }, earnedTotal: { decrement: o.sellerAmount }, commissionTotal: { decrement: o.commission } },
    });
    return { ...p, amount: back };
  }).then((p) => {
    if (!p.customer.resellerId) tellBuyer(p.customer.id, '💸 Refunded to your wallet', `₦${(p.amount / 100).toLocaleString()} for ${p.order.listing.title} is back in your wallet.`);
    return p;
  });
}

/** Seller says the log works. The buyer can then ask the admin. */
export async function declineProblem(problemId: string, storeId: string, note: string) {
  const r = await prisma.orderProblem.updateMany({ where: { id: problemId, storeId, status: 'OPEN' }, data: { status: 'DECLINED', sellerNote: note.slice(0, 500) } });
  if (r.count) {
    const p = await prisma.orderProblem.findUnique({ where: { id: problemId }, select: { customerId: true } });
    if (p) tellBuyer(p.customerId, 'The seller replied to your report', 'They say the log works. Not solved? You can ask the admin to decide in My orders.');
  }
  return r.count > 0;
}

/** Buyer asks the admin to decide: after the seller declines, or when the seller missed the deadline. */
export async function escalateProblem(problemId: string, customerId: string) {
  const r = await prisma.orderProblem.updateMany({
    where: { id: problemId, customerId, OR: [{ status: 'DECLINED' }, { status: 'OPEN', dueAt: { lt: new Date() } }] },
    data: { status: 'ESCALATED' },
  });
  if (r.count) notifyAdmins({ title: '🚩 Bad log sent to admin', body: 'A buyer asked you to decide a bad log report.', url: '/admin/problems', tag: 'problem' });
  return r.count > 0;
}

/** Closed with no replacement or refund: the buyer says it's solved, or the admin sides with the seller. */
export async function closeProblem(problemId: string, by: 'buyer' | 'admin', opts: { customerId?: string; note?: string }) {
  const r = await prisma.orderProblem.updateMany({
    where: { id: problemId, status: { in: UNRESOLVED }, ...(opts.customerId ? { customerId: opts.customerId } : {}) },
    data: { status: 'CLOSED', resolvedBy: by, resolvedAt: new Date(), ...(opts.note ? { adminNote: opts.note.slice(0, 500) } : {}) },
  });
  return r.count > 0;
}
