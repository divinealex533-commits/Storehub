import { Prisma } from '@prisma/client';
import { later, notifyCustomer, notifyStoreOwner } from './push';
import { walletIdOf } from './wallet';
import { livePrice } from './deal';
import { naira } from './format';
import { prisma } from './db';
import { features, type StoreState } from './plans';
import { getSettings } from './settings';

type Tx = Prisma.TransactionClient;

import { BuyError } from './errors';
import { ensureSupplierStock } from './supplier';

export { BuyError };

/** The site's cut of one item (kobo), e.g. 10% of its price. */
export async function commissionOn(unitPrice: number) {
  const { commissionPercent } = await getSettings();
  return Math.round((unitPrice * Math.max(0, Math.min(100, commissionPercent))) / 100);
}

/** Cashback per item (kobo): a share of the price back to the buyer's wallet, paid from (and never more than) the site's commission. */
export async function cashbackOn(unitPrice: number, commission: number) {
  const { cashbackPercent } = await getSettings();
  const pct = Math.max(0, Math.min(10, cashbackPercent || 0));
  return Math.max(0, Math.min(commission, Math.floor((unitPrice * pct) / 100)));
}

/** 📦 Tells the seller when a sale takes a product down to their low-stock level (or sells it out). */
function lowStockAlert(storeId: string, listingId: string, sold: number) {
  later(async () => {
    const l = await prisma.listing.findUnique({ where: { id: listingId }, select: { title: true, supplier: true, store: { select: { lowStockAt: true } } } });
    if (!l || l.supplier) return;
    const left = await prisma.credential.count({ where: { listingId, status: 'AVAILABLE' } });
    const level = l.store.lowStockAt;
    // Only when this sale crossed the line, so the seller gets one alert, not one per sale
    if (left > level || left + sold <= level) return;
    notifyStoreOwner(storeId, {
      title: left === 0 ? '🚫 Sold out' : `📦 Only ${left} left`,
      body: left === 0 ? `${l.title} just sold out. Add logs so buyers can keep buying.` : `${l.title} is running low. Add logs before it sells out.`,
      url: '/dashboard/logs',
      tag: `stock-${listingId}`,
    });
  });
}

/** Adds a sale to the seller's balance: price minus the site's commission. */
async function creditSeller(tx: Tx, storeId: string, gross: number, commission: number) {
  await tx.store.update({
    where: { id: storeId },
    data: { balance: { increment: gross - commission }, earnedTotal: { increment: gross - commission }, commissionTotal: { increment: commission } },
  });
}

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
      prisma.checkout.updateMany({ where: { id: c.id, status: 'AWAITING_PAYMENT' }, data: { status: 'EXPIRED' } }),
    ]);
  }
}

/** Takes `qty` available logins (oldest first), locking them so two buyers never get the same one. */
export async function takeCredentials(tx: Tx, listingId: string, qty: number, status: 'RESERVED' | 'SOLD', checkoutId: string | null) {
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

async function priceFor(store: StoreState & { id: string }, listingId: string, quantity: number, coupon?: string | null) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new BuyError('Choose between 1 and 100 items.');
  const listing = await prisma.listing.findFirst({ where: { id: listingId, storeId: store.id, active: true, hiddenByAdmin: false } });
  if (!listing) throw new BuyError('That product is not available.');
  let percent = 0;
  let couponId: string | null = null;
  if (coupon && features(store).coupons) {
    const r = await checkCoupon(store.id, coupon);
    if ('error' in r) throw new BuyError(r.error);
    percent = r.percent;
    couponId = r.coupon?.id ?? null;
  }
  // Flash deal first, then any coupon on top
  return { listing, percent, couponId, unit: discounted(livePrice(listing), percent) };
}

/** Wallet stores (3-month & yearly): pay from balance and receive the logins straight away. */
export async function buyWithWallet(opts: {
  store: StoreState & { id: string };
  customerId: string;
  listingId: string;
  quantity: number;
  coupon?: string | null;
  source?: 'web' | 'api';
}) {
  const { store, customerId, quantity } = opts;
  // Monthly stores have no top-ups, but a buyer can still spend money refunded to their wallet.
  if (!features(store).live) throw new BuyError('This store is not open right now.');
  await releaseExpiredCheckouts(store.id);
  const { listing, percent, couponId, unit } = await priceFor(store, opts.listingId, quantity, opts.coupon);
  const total = unit * quantity;
  const commission = await commissionOn(unit);
  const cashback = await cashbackOn(unit, commission);
  const buyer = await prisma.customer.findFirst({ where: { id: customerId, storeId: store.id }, select: { walletOwnerId: true } });
  if (!buyer) throw new BuyError('Log in again to buy.');
  // One wallet across stores: linked accounts spend from their main account
  const walletId = buyer.walletOwnerId ?? customerId;
  if (listing.supplier) {
    // Supplier product: check the money first, then buy it from the supplier
    const w = await prisma.customer.findUnique({ where: { id: walletId }, select: { balance: true } });
    if (!w || w.balance < total) throw new BuyError('Your wallet balance is too low. Top up first.');
    await ensureSupplierStock(listing.id, quantity);
  }

  const result = await prisma.$transaction(async (tx) => {
    const paid = await tx.customer.updateMany({ where: { id: walletId, balance: { gte: total } }, data: { balance: { decrement: total } } });
    if (!paid.count) throw new BuyError('Your wallet balance is too low. Top up first.');
    const ids = await takeCredentials(tx, listing.id, quantity, 'SOLD', null);
    await tx.order.createMany({
      data: ids.map((credentialId) => ({ storeId: store.id, customerId, listingId: listing.id, credentialId, amount: unit, commission, sellerAmount: unit - commission, cashback, source: opts.source ?? 'web' })),
    });
    if (cashback > 0) {
      await tx.customer.update({ where: { id: walletId }, data: { balance: { increment: cashback * ids.length } } });
      await tx.walletTx.create({ data: { storeId: store.id, customerId, type: 'CASHBACK', amount: cashback * ids.length, description: `Cashback on ${listing.title}` } });
    }
    await creditSeller(tx, store.id, total, commission * quantity);
    await tx.walletTx.create({
      data: { storeId: store.id, customerId, type: 'PURCHASE', amount: -total, description: `${quantity} × ${listing.title}${percent ? ` (${percent}% off)` : ''}` },
    });
    if (couponId) await tx.coupon.update({ where: { id: couponId }, data: { uses: { increment: 1 } } });
    return { credentialIds: ids, total, title: listing.title, cashback: cashback * ids.length };
  });
  notifySale(store.id, listing.title, quantity, total - commission * quantity);
  lowStockAlert(store.id, listing.id, quantity);
  return result;
}

/** 💰 on the seller's phone for every sale. */
function notifySale(storeId: string, title: string, quantity: number, earned: number) {
  notifyStoreOwner(storeId, {
    title: `💰 New sale: ${naira(earned)}`,
    body: `${quantity > 1 ? `${quantity} × ` : ''}${title}`,
    url: '/dashboard/orders',
    tag: 'sale',
  });
}

function reference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'SH';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/** "Buy now": reserves the logins for 30 minutes while the customer pays online. */
export async function startCheckout(opts: { store: StoreState & { id: string }; customerId: string; listingId: string; quantity: number; coupon?: string | null }) {
  const { store, customerId, quantity } = opts;
  await releaseExpiredCheckouts(store.id);
  const { listing, percent, couponId, unit } = await priceFor(store, opts.listingId, quantity, opts.coupon);
  if (listing.supplier) {
    // Supplier products are bought from the supplier after payment, so nothing is held now
    const have = await prisma.credential.count({ where: { listingId: listing.id, status: 'AVAILABLE' } });
    if (have + listing.supplierStock < quantity) throw new BuyError(have + listing.supplierStock ? `Only ${have + listing.supplierStock} left in stock.` : 'Out of stock.');
  }
  return prisma.$transaction(async (tx) => {
    const checkout = await tx.checkout.create({
      data: {
        reference: reference(),
        storeId: store.id,
        customerId,
        listingId: listing.id,
        quantity,
        unitPrice: unit,
        amount: unit * quantity,
        discount: percent,
        couponId,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
    if (!listing.supplier) await takeCredentials(tx, listing.id, quantity, 'RESERVED', checkout.id);
    return checkout;
  });
}

/**
 * The customer's online payment is confirmed: their reserved logins are sold to them and the seller is credited.
 * If the reservation ran out and the stock is gone, the money goes to the customer's wallet instead.
 */
export async function completeCheckout(checkoutId: string) {
  const pre = await prisma.checkout.findUnique({
    where: { id: checkoutId },
    select: { unitPrice: true, quantity: true, status: true, listingId: true, listing: { select: { supplier: true } }, _count: { select: { credentials: { where: { status: 'RESERVED' } } } } },
  });
  if (!pre) return 'missing' as const;
  const commission = await commissionOn(pre.unitPrice);
  const cashback = await cashbackOn(pre.unitPrice, commission);
  if (pre.listing.supplier && pre.status !== 'COMPLETED' && pre.status !== 'REFUNDED' && pre._count.credentials < pre.quantity) {
    // Paid: now buy the supplier product. If the supplier can't sell, the step below refunds the wallet.
    await ensureSupplierStock(pre.listingId, pre.quantity - pre._count.credentials).catch(() => undefined);
  }
  let sale: { storeId: string; customerId: string; listingId: string; title: string; quantity: number; earned: number } | null = null;
  let refundedTo: { customerId: string; title: string; amount: number } | null = null;
  const outcome = await prisma.$transaction(async (tx) => {
    const c = await tx.checkout.findUnique({ where: { id: checkoutId }, include: { credentials: { select: { id: true, status: true } }, listing: { select: { title: true } } } });
    if (!c || c.status === 'COMPLETED' || c.status === 'REFUNDED') return 'done' as const;
    let ids = c.credentials.filter((x) => x.status === 'RESERVED').map((x) => x.id);
    if (ids.length < c.quantity) {
      await tx.credential.updateMany({ where: { checkoutId: c.id, status: 'RESERVED' }, data: { status: 'AVAILABLE', checkoutId: null } });
      try {
        ids = await takeCredentials(tx, c.listingId, c.quantity, 'RESERVED', c.id);
      } catch {
        await tx.customer.update({ where: { id: await walletIdOf(tx, c.customerId) }, data: { balance: { increment: c.amount } } });
        await tx.walletTx.create({ data: { storeId: c.storeId, customerId: c.customerId, type: 'REFUND', amount: c.amount, description: `${c.listing.title} sold out before payment finished: refunded to wallet` } });
        await tx.checkout.update({ where: { id: c.id }, data: { status: 'REFUNDED', paidAt: new Date() } });
        refundedTo = { customerId: c.customerId, title: c.listing.title, amount: c.amount };
        return 'refunded' as const;
      }
    }
    await tx.credential.updateMany({ where: { id: { in: ids } }, data: { status: 'SOLD' } });
    await tx.order.createMany({
      data: ids.map((credentialId) => ({ storeId: c.storeId, customerId: c.customerId, listingId: c.listingId, credentialId, amount: c.unitPrice, commission, sellerAmount: c.unitPrice - commission, cashback, checkoutId: c.id })),
    });
    if (cashback > 0) {
      await tx.customer.update({ where: { id: await walletIdOf(tx, c.customerId) }, data: { balance: { increment: cashback * ids.length } } });
      await tx.walletTx.create({ data: { storeId: c.storeId, customerId: c.customerId, type: 'CASHBACK', amount: cashback * ids.length, description: `Cashback on ${c.listing.title}` } });
    }
    await creditSeller(tx, c.storeId, c.amount, commission * ids.length);
    if (c.couponId) await tx.coupon.updateMany({ where: { id: c.couponId }, data: { uses: { increment: 1 } } });
    await tx.checkout.update({ where: { id: c.id }, data: { status: 'COMPLETED', paidAt: new Date() } });
    sale = { storeId: c.storeId, customerId: c.customerId, listingId: c.listingId, title: c.listing.title, quantity: ids.length, earned: (c.unitPrice - commission) * ids.length };
    return 'completed' as const;
  });
  if (sale) {
    const x = sale as { storeId: string; customerId: string; listingId: string; title: string; quantity: number; earned: number };
    notifySale(x.storeId, x.title, x.quantity, x.earned);
    lowStockAlert(x.storeId, x.listingId, x.quantity);
    notifyCustomer(x.customerId, { title: '✅ Your order is ready', body: `${x.quantity > 1 ? `${x.quantity} × ` : ''}${x.title}: tap to see your login.${cashback > 0 ? ` +${naira(cashback * x.quantity)} cashback in your wallet.` : ''}`, url: '/account?tab=orders', tag: 'order' });
  }
  if (refundedTo) {
    const r = refundedTo as { customerId: string; title: string; amount: number };
    notifyCustomer(r.customerId, { title: '💸 Refunded to your wallet', body: `${r.title} sold out while you paid, so ${naira(r.amount)} went to your wallet.`, url: '/account?tab=wallet', tag: 'order' });
  }
  return outcome;
}

/** A wallet top-up was paid online: credit the customer, and pay the referrer's bonus on a first top-up. */
export async function creditTopup(customerId: string, amount: number) {
  await creditTopupTx(customerId, amount);
  notifyCustomer(customerId, { title: `👛 Wallet topped up: ${naira(amount)}`, body: 'Your money is in. Tap to shop.', url: '/', tag: 'wallet' });
}

async function creditTopupTx(customerId: string, amount: number) {
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, include: { store: true } });
    await tx.customer.update({ where: { id: c.walletOwnerId ?? c.id }, data: { balance: { increment: amount } } });
    await tx.walletTx.create({ data: { storeId: c.storeId, customerId, type: 'DEPOSIT', amount, description: 'Wallet top-up (online payment)' } });
    const store = c.store;
    if (features(store).referrals && c.referredById && !c.referralPaid && amount >= store.referralMinDeposit && store.referralPercent > 0) {
      const bonus = Math.floor((amount * store.referralPercent) / 100);
      await tx.customer.update({ where: { id: c.id }, data: { referralPaid: true } });
      // The seller sets the bonus %, so the seller pays it from their earnings. No balance, no bonus:
      // the site never credits money that nobody paid in.
      const funded = bonus > 0 ? (await tx.store.updateMany({ where: { id: store.id, balance: { gte: bonus } }, data: { balance: { decrement: bonus } } })).count : 0;
      if (funded) {
        await tx.customer.update({ where: { id: await walletIdOf(tx, c.referredById) }, data: { balance: { increment: bonus } } });
        await tx.walletTx.create({ data: { storeId: store.id, customerId: c.referredById, type: 'REFERRAL', amount: bonus, description: `Referral bonus: ${c.name} topped up` } });
      }
    }
  });
}

/** The reseller's record in a store's users pool (made the first time they buy there). */
async function resellerCustomer(tx: Tx, storeId: string, user: { id: string; name: string }) {
  const existing = await tx.customer.findUnique({ where: { storeId_resellerId: { storeId, resellerId: user.id } } });
  if (existing) return existing;
  const crypto = await import('node:crypto');
  return tx.customer.create({
    data: {
      storeId,
      resellerId: user.id,
      name: `${user.name} (API)`,
      // Not a real address and never used to log in: it only records the reseller's orders in this store.
      email: `api-${user.id}@reseller.invalid`,
      passwordHash: `!api-${crypto.randomBytes(16).toString('hex')}`,
      referralCode: `API${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    },
  });
}

/**
 * Marketplace API: a reseller buys from any live store, paid from their API wallet.
 * The seller is credited as for any sale (minus the site's commission).
 */
export async function buyAsReseller(userId: string, listingId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new BuyError('quantity must be between 1 and 100.');
  const listing = await prisma.listing.findFirst({ where: { id: listingId, active: true, hiddenByAdmin: false }, include: { store: true } });
  if (!listing || !features(listing.store).live) throw new BuyError('That product is not available.');
  await releaseExpiredCheckouts(listing.storeId);
  const unit = livePrice(listing);
  const total = unit * quantity;
  const commission = await commissionOn(unit);
  if (listing.supplier) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { balance: true } });
    if (!u || u.balance < total) throw new BuyError('Your API wallet balance is too low. Top up first.');
    await ensureSupplierStock(listing.id, quantity);
  }

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, name: true } });
    const paid = await tx.user.updateMany({ where: { id: userId, role: 'RESELLER', balance: { gte: total } }, data: { balance: { decrement: total } } });
    if (!paid.count) throw new BuyError('Your API wallet balance is too low. Top up first.');
    const ids = await takeCredentials(tx, listing.id, quantity, 'SOLD', null);
    const customer = await resellerCustomer(tx, listing.storeId, user);
    await tx.order.createMany({
      data: ids.map((credentialId) => ({ storeId: listing.storeId, customerId: customer.id, listingId: listing.id, credentialId, amount: unit, commission, sellerAmount: unit - commission, source: 'api' })),
    });
    await creditSeller(tx, listing.storeId, total, commission * quantity);
    await tx.resellerTx.create({ data: { userId, type: 'purchase', amount: -total, description: `${quantity} × ${listing.title} (${listing.store.name})` } });
    return { credentialIds: ids, total, unit, title: listing.title, storeName: listing.store.name, customerId: customer.id };
  });
  notifySale(listing.storeId, listing.title, quantity, total - commission * quantity);
  lowStockAlert(listing.storeId, listing.id, quantity);
  return result;
}
