import { Prisma } from '@prisma/client';
import { prisma } from './db';
import { features, type StoreState } from './plans';
import { getSettings } from './settings';

/** The site's cut of one item (kobo), e.g. 10% of its price. */
async function commissionOn(unitPrice: number) {
  const { commissionPercent } = await getSettings();
  return Math.round((unitPrice * Math.max(0, Math.min(100, commissionPercent))) / 100);
}

type Tx = Prisma.TransactionClient;

export class BuyError extends Error {}

/** Checkouts not paid in time are ended and their logins go back to the pool. */
export async function releaseExpiredCheckouts(storeId?: string) {
  const expired = await prisma.checkout.findMany({
    where: { status: 'AWAITING_PAYMENT', expiresAt: { lt: new Date() }, ...(storeId ? { storeId } : {}) },
    select: { id: true },
    take: 200,
  });
  for (const c of expired) {
    await prisma.$transaction([
      prisma.credential.updateMany({ where: { checkoutId: c.id, status: 'RESERVED' }, data: { status: 'AVAILABLE', checkoutId: null } }),
      prisma.checkout.update({ where: { id: c.id }, data: { status: 'EXPIRED' } }),
    ]);
  }
}

/** Takes `qty` available logins (oldest first), locking them so two buyers never get the same one. */
async function takeCredentials(tx: Tx, listingId: string, qty: number, status: 'RESERVED' | 'SOLD', checkoutId: string | null) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    UPDATE "Credential" SET status = ${status}::"CredentialStatus", "checkoutId" = ${checkoutId}
    WHERE id IN (
      SELECT id FROM "Credential"
      WHERE "listingId" = ${listingId} AND status = 'AVAILABLE'::"CredentialStatus"
      ORDER BY "createdAt" ASC
      LIMIT ${qty}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
  if (rows.length < qty) throw new BuyError(rows.length ? `Only ${rows.length} left in stock.` : 'Out of stock.');
  return rows.map((r) => r.id);
}

/** Checks a Pro store's coupon. Returns the discount percent, or an error. */
export async function checkCoupon(storeId: string, code: string | null | undefined) {
  const c = code?.trim().toUpperCase();
  if (!c) return { percent: 0, coupon: null as null | { id: string } };
  const coupon = await prisma.coupon.findUnique({ where: { storeId_code: { storeId, code: c } } });
  if (!coupon || !coupon.active) return { error: 'That coupon code is not valid.' };
  if (coupon.expiresAt && coupon.expiresAt < new Date()) return { error: 'That coupon has expired.' };
  if (coupon.maxUses && coupon.uses >= coupon.maxUses) return { error: 'That coupon has been used up.' };
  return { percent: coupon.percent, coupon: { id: coupon.id } };
}

export const discounted = (unitPrice: number, percent: number) => Math.max(0, Math.round(unitPrice * (1 - percent / 100)));

/** Wallet stores (3-month & yearly): pay from balance and receive the logins straight away. */
export async function buyWithWallet(opts: {
  store: StoreState & { id: string };
  customerId: string;
  listingId: string;
  quantity: number;
  coupon?: string | null;
  source?: 'web' | 'api';
}) {
  const { store, customerId, listingId, quantity } = opts;
  if (!features(store).wallet) throw new BuyError('This store does not accept wallet payments.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new BuyError('Choose between 1 and 100 items.');

  const listing = await prisma.listing.findFirst({ where: { id: listingId, storeId: store.id, active: true, hiddenByAdmin: false } });
  if (!listing) throw new BuyError('That product is not available.');

  let percent = 0;
  let couponId: string | null = null;
  if (opts.coupon && features(store).coupons) {
    const r = await checkCoupon(store.id, opts.coupon);
    if ('error' in r) throw new BuyError(r.error);
    percent = r.percent;
    couponId = r.coupon?.id ?? null;
  }
  const unit = discounted(listing.price, percent);
  const total = unit * quantity;
  const commission = await commissionOn(unit);

  return prisma.$transaction(async (tx) => {
    const paid = await tx.customer.updateMany({ where: { id: customerId, storeId: store.id, balance: { gte: total } }, data: { balance: { decrement: total } } });
    if (!paid.count) throw new BuyError('Your wallet balance is too low. Top up first.');
    const ids = await takeCredentials(tx, listing.id, quantity, 'SOLD', null);
    await tx.order.createMany({
      data: ids.map((credentialId) => ({ storeId: store.id, customerId, listingId: listing.id, credentialId, amount: unit, commission, source: opts.source ?? 'web' })),
    });
    if (commission) await tx.store.update({ where: { id: store.id }, data: { commissionOwed: { increment: commission * ids.length } } });
    await tx.walletTx.create({
      data: {
        storeId: store.id,
        customerId,
        type: 'PURCHASE',
        amount: -total,
        description: `${quantity} × ${listing.title}${percent ? ` (${percent}% off)` : ''}`,
      },
    });
    if (couponId) await tx.coupon.update({ where: { id: couponId }, data: { uses: { increment: 1 } } });
    return { credentialIds: ids, total, title: listing.title };
  });
}

function reference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'SH';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/** Monthly stores: reserve the logins for 45 minutes while the customer pays by transfer. */
export async function startCheckout(opts: { storeId: string; customerId: string; listingId: string; quantity: number }) {
  const { storeId, customerId, listingId, quantity } = opts;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new BuyError('Choose between 1 and 100 items.');
  await releaseExpiredCheckouts(storeId);
  const listing = await prisma.listing.findFirst({ where: { id: listingId, storeId, active: true, hiddenByAdmin: false } });
  if (!listing) throw new BuyError('That product is not available.');

  return prisma.$transaction(async (tx) => {
    const checkout = await tx.checkout.create({
      data: {
        reference: reference(),
        storeId,
        customerId,
        listingId,
        quantity,
        unitPrice: listing.price,
        amount: listing.price * quantity,
        expiresAt: new Date(Date.now() + 45 * 60 * 1000),
      },
    });
    await takeCredentials(tx, listing.id, quantity, 'RESERVED', checkout.id);
    return checkout;
  });
}

/** Seller confirms a checkout payment: the reserved logins are sold to the customer. */
export async function approveCheckout(checkoutId: string, storeId: string) {
  const pre = await prisma.checkout.findFirst({ where: { id: checkoutId, storeId }, select: { unitPrice: true } });
  const commission = pre ? await commissionOn(pre.unitPrice) : 0;
  return prisma.$transaction(async (tx) => {
    const c = await tx.checkout.findFirst({ where: { id: checkoutId, storeId }, include: { credentials: { select: { id: true } } } });
    if (!c) throw new BuyError('Checkout not found.');
    if (c.status !== 'UNDER_REVIEW' && c.status !== 'AWAITING_PAYMENT') throw new BuyError('This checkout was already handled.');
    const ids = c.credentials.map((x) => x.id);
    if (ids.length < c.quantity) {
      // The reservation ran out: try to take fresh stock instead.
      await tx.credential.updateMany({ where: { checkoutId: c.id }, data: { status: 'AVAILABLE', checkoutId: null } });
      ids.splice(0, ids.length, ...(await takeCredentials(tx, c.listingId, c.quantity, 'RESERVED', c.id)));
    }
    await tx.credential.updateMany({ where: { id: { in: ids } }, data: { status: 'SOLD' } });
    await tx.order.createMany({
      data: ids.map((credentialId) => ({ storeId, customerId: c.customerId, listingId: c.listingId, credentialId, amount: c.unitPrice, commission, checkoutId: c.id })),
    });
    if (commission) await tx.store.update({ where: { id: storeId }, data: { commissionOwed: { increment: commission * ids.length } } });
    await tx.checkout.update({ where: { id: c.id }, data: { status: 'COMPLETED', reviewedAt: new Date() } });
  });
}

export async function rejectCheckout(checkoutId: string, storeId: string, reason: string) {
  const c = await prisma.checkout.findFirst({ where: { id: checkoutId, storeId } });
  if (!c || c.status === 'COMPLETED' || c.status === 'REJECTED') throw new BuyError('This checkout was already handled.');
  await prisma.$transaction([
    prisma.credential.updateMany({ where: { checkoutId: c.id, status: 'RESERVED' }, data: { status: 'AVAILABLE', checkoutId: null } }),
    prisma.checkout.update({ where: { id: c.id }, data: { status: 'REJECTED', rejectReason: reason.slice(0, 300), reviewedAt: new Date() } }),
  ]);
}

/** Seller approves a wallet top-up; pays the referrer's bonus on a customer's first approved top-up. */
export async function approveDeposit(depositId: string, store: StoreState & { id: string; referralPercent: number; referralMinDeposit: number }, amount: number) {
  return prisma.$transaction(async (tx) => {
    const d = await tx.deposit.findFirst({ where: { id: depositId, storeId: store.id }, include: { customer: true } });
    if (!d) throw new BuyError('Top-up not found.');
    if (d.status !== 'PENDING') throw new BuyError('This top-up was already handled.');
    await tx.deposit.update({ where: { id: d.id }, data: { status: 'APPROVED', approvedAmount: amount, reviewedAt: new Date() } });
    await tx.customer.update({ where: { id: d.customerId }, data: { balance: { increment: amount } } });
    await tx.walletTx.create({ data: { storeId: store.id, customerId: d.customerId, type: 'DEPOSIT', amount, description: 'Wallet top-up (bank transfer)' } });

    const c = d.customer;
    if (features(store).referrals && c.referredById && !c.referralPaid && amount >= store.referralMinDeposit && store.referralPercent > 0) {
      const bonus = Math.floor((amount * store.referralPercent) / 100);
      await tx.customer.update({ where: { id: c.id }, data: { referralPaid: true } });
      if (bonus > 0) {
        await tx.customer.update({ where: { id: c.referredById }, data: { balance: { increment: bonus } } });
        await tx.walletTx.create({
          data: { storeId: store.id, customerId: c.referredById, type: 'REFERRAL', amount: bonus, description: `Referral bonus: ${c.name} topped up` },
        });
      }
    }
  });
}
