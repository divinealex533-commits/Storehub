'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import type { Plan, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { naira } from '@/lib/format';
import { readImage } from '@/lib/image';
import { hasPlan, isLive, PLANS } from '@/lib/plans';
import { bulkRows, singleRows } from '@/lib/pool';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { originFrom, startPayment } from '@/lib/payments';
import { BuyError } from '@/lib/purchase';
import { settleReportFee } from '@/lib/reports';
import { getSettings } from '@/lib/settings';
import { cleanDomain } from '@/lib/store';
import { themeStyleOf } from '@/lib/storeTier';
import { logActivity } from '@/lib/activity';
import { notifyAdmins, notifyStoreCustomers } from '@/lib/push';
import { alertSaved } from '@/lib/wishlist';
import { livePrice } from '@/lib/deal';
import type { FormState } from './types';

const kobo = (n: number) => Math.round(n * 100);

/** The seller, requiring an active store (and optionally a minimum plan). */
async function liveSeller(min?: Plan) {
  const s = await requireSeller();
  if (!isLive(s.store)) return { error: 'Your store is not active. Subscribe to a plan first.' } as const;
  if (min && !hasPlan(s.store.plan, min)) return { error: `This needs the ${PLANS[min].name} plan or higher.` } as const;
  return s;
}

const done = () => revalidatePath('/dashboard', 'layout');

// ── Subscription ─────────────────────────────────────

export async function submitSubscription(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const plan = String(fd.get('plan')) as Plan;
  if (!(plan in PLANS)) return { error: 'Choose a plan.' };
  const senderName = String(fd.get('senderName') ?? '').trim().slice(0, 80);
  if (senderName.length < 2) return { error: 'Enter the name on the account you paid from.' };
  const bankAccountId = String(fd.get('bankAccountId') ?? '') || null;
  const img = await readImage(fd.get('proof'), 5 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  if (!img.image) return { error: 'Upload a screenshot of your transfer receipt.' };

  const pending = await prisma.subscription.count({ where: { storeId: store.id, status: 'PENDING' } });
  if (pending) return { error: 'You already have a payment waiting for approval.' };

  const settings = await getSettings();
  await prisma.subscription.create({
    data: {
      storeId: store.id,
      plan,
      amount: kobo(settings.prices[plan]),
      days: PLANS[plan].days,
      bankAccountId,
      senderName,
      proof: img.image.data,
      proofType: img.image.type,
    },
  });
  notifyAdmins({ title: `🧾 Plan payment to approve`, body: `${store.name} sent ₦${settings.prices[plan].toLocaleString()} for the ${PLANS[plan].name} plan.`, url: '/admin/subscriptions', tag: 'plan' });
  await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'subscription.paid', detail: `${store.name} paid for the ${PLANS[plan].name} plan (waiting for approval).` });
  done();
  return { ok: 'Payment sent for approval. Your store opens as soon as the admin confirms it.' };
}

// ── Paying online (plan, report fee) ─────────────────

export async function paySubscriptionOnline(_: FormState, fd: FormData): Promise<FormState> {
  const { user, store } = await requireSeller();
  const plan = String(fd.get('plan')) as Plan;
  if (!(plan in PLANS)) return { error: 'Choose a plan.' };
  const settings = await getSettings();
  const pay = await startPayment({
    provider: fd.get('method') === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE',
    purpose: 'SUBSCRIPTION',
    amount: kobo(settings.prices[plan]),
    email: user.email,
    name: user.name,
    origin: originFrom(await headers()),
    returnTo: '/dashboard/subscribe',
    storeId: store.id,
    plan,
    description: `${settings.name} ${PLANS[plan].name} plan for ${store.name}`,
  });
  if ('error' in pay) return { error: pay.error };
  redirect(pay.url);
}

/** Pay the report fee: from the earnings balance, or online. Reopens the store. */
export async function payReportFee(_: FormState, fd: FormData): Promise<FormState> {
  const { user, store } = await requireSeller();
  if (!store.reportFeeDue) return { error: 'You have no report fee to pay.' };
  if (fd.get('method') === 'BALANCE') {
    const r = await prisma.store.updateMany({ where: { id: store.id, balance: { gte: store.reportFeeDue } }, data: { balance: { decrement: store.reportFeeDue } } });
    if (!r.count) return { error: 'Your balance is too low. Pay online instead.' };
    await settleReportFee(store.id, `paid from ${store.name}'s balance (${naira(store.reportFeeDue)})`);
    done();
    return { ok: 'Fee paid. Your store is open again.' };
  }
  const pay = await startPayment({
    provider: fd.get('method') === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE',
    purpose: 'REPORT_FEE',
    amount: store.reportFeeDue,
    email: user.email,
    name: user.name,
    origin: originFrom(await headers()),
    returnTo: '/dashboard/reports',
    storeId: store.id,
    description: `Report fee for ${store.name}`,
  });
  if ('error' in pay) return { error: pay.error };
  redirect(pay.url);
}

// ── Earnings & withdrawals ───────────────────────────

/** The seller asks to be paid out. The amount is held from their balance until the admin pays or rejects it. */
export async function requestWithdrawal(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const amount = kobo(Number(fd.get('amount')));
  const { minWithdrawal } = await getSettings();
  if (!Number.isFinite(amount) || amount < minWithdrawal * 100) return { error: `The smallest withdrawal is ₦${minWithdrawal.toLocaleString()}.` };
  if (!store.bankName || !store.accountNumber || !store.accountName) return { error: 'Add your bank account in Store settings first.' };
  if (await prisma.withdrawal.count({ where: { storeId: store.id, status: 'PENDING' } })) return { error: 'You already have a withdrawal waiting. Please wait for it first.' };
  if (await prisma.orderProblem.count({ where: { storeId: store.id, status: { in: ['OPEN', 'DECLINED', 'ESCALATED'] } } })) {
    return { error: 'You have bad log reports waiting. Replace or refund them in Bad log reports first, then withdraw.' };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const r = await tx.store.updateMany({ where: { id: store.id, balance: { gte: amount } }, data: { balance: { decrement: amount } } });
      if (!r.count) throw new BuyError('That is more than your balance.');
      await tx.withdrawal.create({ data: { storeId: store.id, amount, bankName: store.bankName, accountName: store.accountName, accountNumber: store.accountNumber } });
    });
  } catch (e) {
    return { error: e instanceof BuyError ? e.message : 'Something went wrong.' };
  }
  await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'withdrawal.requested', detail: `${store.name} asked to withdraw ${naira(amount)}.` });
  notifyAdmins({ title: `💸 Withdrawal request: ${naira(amount)}`, body: `${store.name} wants to be paid to ${store.bankName}.`, url: '/admin/withdrawals', tag: 'withdrawal' });
  done();
  return { ok: `Withdrawal of ${naira(amount)} requested. You'll be paid into ${store.bankName} ${store.accountNumber}.` };
}

// ── Store settings ───────────────────────────────────

const settingsSchema = z.object({
  name: z.string().trim().min(2, 'Enter a store name.').max(40),
  bio: z.string().trim().max(400).default(''),
  bankName: z.string().trim().max(60).default(''),
  accountName: z.string().trim().max(80).default(''),
  accountNumber: z.string().trim().max(20).default(''),
  whatsapp: z.string().trim().max(20).default(''),
  telegram: z.string().trim().max(60).default(''),
});

export async function saveStoreSettings(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const parsed = settingsSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const data: Prisma.StoreUpdateInput = { ...parsed.data, hideSoldOut: fd.get('hideSoldOut') === 'on' };
  const low = Number(fd.get('lowStockAt'));
  if (Number.isFinite(low)) data.lowStockAt = Math.min(1000, Math.max(0, Math.round(low)));
  if (hasPlan(store.plan, 'STANDARD')) {
    const pct = Number(fd.get('referralPercent'));
    const min = Number(fd.get('referralMinDeposit'));
    if (Number.isFinite(pct)) data.referralPercent = Math.min(50, Math.max(0, Math.round(pct)));
    if (Number.isFinite(min)) data.referralMinDeposit = kobo(Math.max(0, min));
  }
  await prisma.store.update({ where: { id: store.id }, data });
  const p = parsed.data;
  if (p.bankName !== (store.bankName ?? '') || p.accountNumber !== (store.accountNumber ?? '') || p.accountName !== (store.accountName ?? '')) {
    await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'bank.changed', detail: `${store.name} changed their payout bank to ${p.bankName} ${p.accountNumber} (${p.accountName}).` });
  }
  done();
  revalidatePath(`/s/${store.slug}`, 'layout');
  return { ok: 'Store settings saved.' };
}

export async function saveTheme(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller('PRO');
  if ('error' in s) return s;
  const accent = String(fd.get('accentColor') ?? '');
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) return { error: 'Pick a brand colour.' };
  const img = await readImage(fd.get('logo'), 2 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  const remove = fd.get('removeLogo') === 'on';
  await prisma.$transaction(async (tx) => {
    await tx.store.update({
      where: { id: s.store.id },
      data: {
        accentColor: accent,
        themeStyle: themeStyleOf(String(fd.get('themeStyle') ?? '')),
        tagline: String(fd.get('tagline') ?? '').trim().slice(0, 120),
        announcement: String(fd.get('announcement') ?? '').trim().slice(0, 200),
        ...(img.image ? { logoAt: new Date() } : remove ? { logoAt: null } : {}),
      },
    });
    if (img.image) await tx.storeLogo.upsert({ where: { storeId: s.store.id }, create: { storeId: s.store.id, ...img.image }, update: img.image });
    else if (remove) await tx.storeLogo.deleteMany({ where: { storeId: s.store.id } });
  });
  done();
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  return { ok: 'Theme saved.' };
}

// ── Domain ───────────────────────────────────────────

export async function setDomainChoice(fd: FormData) {
  const { store } = await requireSeller();
  const choice = fd.get('choice') === 'OWN' ? 'OWN' : 'SITE';
  await prisma.store.update({ where: { id: store.id }, data: { domainChoice: choice } });
  done();
}

export async function requestDomain(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const domain = cleanDomain(String(fd.get('domain') ?? ''));
  if (!domain) return { error: 'Type the domain you want, e.g. mystore.com' };
  const open = await prisma.domainRequest.count({ where: { storeId: store.id, status: { in: ['REQUESTED', 'PURCHASED'] } } });
  if (open) return { error: 'You already have a domain request in progress.' };
  await prisma.domainRequest.create({ data: { storeId: store.id, domain, note: String(fd.get('note') ?? '').trim().slice(0, 300) } });
  await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'domain.requested', detail: `${store.name} asked for the domain ${domain}.` });
  await prisma.store.update({ where: { id: store.id }, data: { domainChoice: 'OWN' } });
  done();
  return { ok: `Request for ${domain} sent. Now text the admin so they can buy it for you.` };
}

// ── Listings (listing pool) ──────────────────────────

const listingSchema = z.object({
  platform: z.string().trim().min(1, 'Choose a platform.').max(40),
  title: z.string().trim().min(3, 'Give the product a title.').max(120),
  description: z.string().trim().max(1000).optional().default(''),
  price: z.coerce.number().positive('Enter a price above ₦0.').max(100_000_000),
});

async function pickedCategory(fd: FormData) {
  const id = String(fd.get('categoryId') ?? '');
  if (!id) return null;
  return (await prisma.category.findUnique({ where: { id }, select: { id: true } }))?.id ?? null;
}

export async function createListing(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const parsed = listingSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const img = await readImage(fd.get('image'), 3 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  const { platform, title, description, price } = parsed.data;
  await prisma.listing.create({
    data: {
      storeId: s.store.id,
      categoryId: await pickedCategory(fd),
      platform,
      title,
      description,
      price: kobo(price),
      ...(img.image ? { imageAt: new Date(), image: { create: img.image } } : {}),
    },
  });
  await logActivity({ storeId: s.store.id, actor: 'seller', actorName: s.store.name, action: 'product.created', detail: `${s.store.name} added the product “${title}” (${naira(kobo(price))}).` });
  done();
  return { ok: `Product “${title}” created. Now add logs to it in the logs pool.` };
}

export async function editListing(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const id = String(fd.get('id') ?? '');
  const own = await prisma.listing.findFirst({ where: { id, storeId: s.store.id }, select: { id: true, price: true, dealPercent: true, dealEndsAt: true } });
  if (!own) return { error: 'That product no longer exists.' };
  const parsed = listingSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const img = await readImage(fd.get('image'), 3 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  const remove = fd.get('removeImage') === 'on';
  const { platform, title, description, price } = parsed.data;
  await prisma.$transaction(async (tx) => {
    await tx.listing.update({
      where: { id },
      data: {
        categoryId: await pickedCategory(fd),
        platform,
        title,
        description,
        price: kobo(price),
        active: fd.get('active') === 'on',
        ...(img.image ? { imageAt: new Date() } : remove ? { imageAt: null } : {}),
      },
    });
    if (img.image) await tx.listingImage.upsert({ where: { listingId: id }, create: { listingId: id, ...img.image }, update: img.image });
    else if (remove) await tx.listingImage.deleteMany({ where: { listingId: id } });
  });
  alertSaved([{ id, price: livePrice(own) }], 'price');
  done();
  return { ok: `Saved “${title}”.` };
}

export async function toggleListing(fd: FormData) {
  const s = await liveSeller();
  if ('error' in s) return;
  await prisma.listing.updateMany({ where: { id: String(fd.get('id')), storeId: s.store.id }, data: { active: fd.get('active') === 'true' } });
  done();
}

/** Deletes a product with no sales; one with sales is hidden so order history stays. */
export async function deleteListing(fd: FormData) {
  const s = await liveSeller();
  if ('error' in s) return;
  const id = String(fd.get('id'));
  const l = await prisma.listing.findFirst({ where: { id, storeId: s.store.id }, select: { _count: { select: { orders: true, checkouts: true } } } });
  if (!l) return;
  if (l._count.orders || l._count.checkouts) {
    await prisma.$transaction([
      prisma.listing.update({ where: { id }, data: { active: false } }),
      prisma.credential.deleteMany({ where: { listingId: id, status: 'AVAILABLE' } }),
    ]);
  } else {
    await prisma.listing.delete({ where: { id } });
  }
  done();
}

// ── Logs pool ────────────────────────────────────────

async function ownListing(storeId: string, fd: FormData) {
  const id = String(fd.get('listingId') ?? '');
  return prisma.listing.findFirst({
    where: { id, storeId },
    select: { id: true, title: true, price: true, active: true, hiddenByAdmin: true, _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } },
  });
}

/** A sold-out product got new logs: tell the store's customers (those with notifications on). */
function announceRestock(storeId: string, storeName: string, listing: { id: string; title: string; price: number; active: boolean; hiddenByAdmin: boolean; _count: { credentials: number } }, added: number) {
  if (listing._count.credentials > 0 || !added || !listing.active || listing.hiddenByAdmin) return;
  notifyStoreCustomers(storeId, { title: `🆕 Back in stock at ${storeName}`, body: `${listing.title}: ${naira(listing.price)}. ${added} available now, first come first served.`, url: `/p/${listing.id}`, tag: `restock-${listing.id}` });
}

export async function addCredential(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const listing = await ownListing(s.store.id, fd);
  if (!listing) return { error: 'Choose which product these logs belong to.' };
  const r = singleRows(fd);
  if ('error' in r) return r;
  await prisma.credential.createMany({ data: r.rows.map((row) => ({ ...row, storeId: s.store.id, listingId: listing.id })) });
  await logActivity({ storeId: s.store.id, actor: 'seller', actorName: s.store.name, action: 'logs.added', detail: `${s.store.name} added ${r.rows.length} log${r.rows.length === 1 ? '' : 's'}.` });
  announceRestock(s.store.id, s.store.name, listing, r.rows.length);
  done();
  return { ok: r.rows.length === 1 ? `Added “${r.rows[0]!.login}” to the pool.` : `Added ${r.rows.length} logs to the pool.` };
}

export async function addBulk(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const listing = await ownListing(s.store.id, fd);
  if (!listing) return { error: 'Choose which product these logs belong to.' };
  const r = bulkRows(fd);
  if ('error' in r) return r;
  if (r.rows.length) {
    await prisma.credential.createMany({ data: r.rows.map((row) => ({ ...row, storeId: s.store.id, listingId: listing.id })) });
    await logActivity({ storeId: s.store.id, actor: 'seller', actorName: s.store.name, action: 'logs.added', detail: `${s.store.name} added ${r.rows.length} logs.` });
    announceRestock(s.store.id, s.store.name, listing, r.rows.length);
  }
  done();
  const parts = [`Added ${r.rows.length} log${r.rows.length === 1 ? '' : 's'}.`];
  if (r.bad) parts.push(`${r.bad} line${r.bad === 1 ? '' : 's'} not in login:password format (skipped).`);
  return r.rows.length ? { ok: parts.join(' ') } : { error: parts.slice(1).join(' ') || 'Nothing was added.' };
}

export async function deleteCredential(fd: FormData) {
  const s = await liveSeller();
  if ('error' in s) return;
  await prisma.credential.deleteMany({ where: { id: String(fd.get('id')), storeId: s.store.id, status: 'AVAILABLE' } });
  done();
}

/** Shows the seller one of their own logs (password + details). */
export async function revealOwnCredential(id: string) {
  const { store } = await requireSeller();
  const c = await prisma.credential.findFirst({ where: { id, storeId: store.id } });
  if (!c) return null;
  try {
    return decryptSecret(c.secretEnc);
  } catch {
    return null;
  }
}

// ── Users pool ───────────────────────────────────────

export async function creditCustomer(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller('STANDARD');
  if ('error' in s) return s;
  const id = String(fd.get('id'));
  const amount = kobo(Number(fd.get('amount')));
  if (!Number.isFinite(amount) || amount === 0) return { error: 'Enter an amount (use minus to remove money).' };
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 120) || (amount > 0 ? 'Added by the store' : 'Removed by the store');
  try {
    await prisma.$transaction(async (tx) => {
      // Credit given to a customer comes out of the seller's own balance (and goes back to it when removed).
      if (amount > 0) {
        const paid = await tx.store.updateMany({ where: { id: s.store.id, balance: { gte: amount } }, data: { balance: { decrement: amount } } });
        if (!paid.count) throw new BuyError('Your earnings balance is too low to give that much.');
      } else {
        await tx.store.update({ where: { id: s.store.id }, data: { balance: { increment: -amount } } });
      }
      const target = await tx.customer.findFirst({ where: { id, storeId: s.store.id }, select: { id: true, walletOwnerId: true } });
      if (!target) throw new BuyError('Customer not found.');
      // A shared (marketplace-wide) wallet can receive credit here, but money can't be taken out of it by one store
      if (target.walletOwnerId && amount < 0) throw new BuyError('This buyer uses one wallet across the marketplace: you can add credit but not remove it.');
      const r = await tx.customer.updateMany({
        where: { id: target.walletOwnerId ?? target.id, ...(amount < 0 ? { balance: { gte: -amount } } : {}) },
        data: { balance: { increment: amount } },
      });
      if (!r.count) throw new BuyError('The customer doesn’t have that much to remove.');
      await tx.walletTx.create({ data: { storeId: s.store.id, customerId: id, type: 'ADJUSTMENT', amount, description: reason } });
    });
  } catch (e) {
    return { error: e instanceof BuyError ? e.message : 'Something went wrong.' };
  }
  done();
  return { ok: `${amount > 0 ? 'Added' : 'Removed'} ${naira(amount)}.` };
}

export async function toggleBanCustomer(fd: FormData) {
  const { store } = await requireSeller();
  const banned = fd.get('banned') === 'true';
  await prisma.customer.updateMany({
    // A block placed by the admin can only be lifted by the admin
    where: { id: String(fd.get('id')), storeId: store.id, ...(banned ? {} : { blockedByAdmin: false }) },
    data: banned ? { banned: true, blockedAt: new Date(), sessionVersion: { increment: 1 } } : { banned: false, blockReason: null, blockedAt: null },
  });
  done();
}

/** A customer forgot their password and texted the seller: the seller sets a new one. */
export async function setCustomerPassword(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const password = String(fd.get('password') ?? '');
  if (password.length < 6 || password.length > 100) return { error: 'Password must be at least 6 characters.' };
  if (password !== String(fd.get('confirmPassword') ?? '')) return { error: 'The two passwords don’t match.' };
  const res = await prisma.customer.updateMany({
    where: { id: String(fd.get('id')), storeId: store.id, resellerId: null },
    data: { passwordHash: await bcrypt.hash(password, 10), sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null },
  });
  if (!res.count) return { error: 'Customer not found.' };
  return { ok: 'Password changed. Send the new password to the customer.' };
}

// ── Coupons (Pro) ────────────────────────────────────

export async function createCoupon(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller('PRO');
  if ('error' in s) return s;
  const code = String(fd.get('code') ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return { error: 'Use 3–20 letters or numbers for the code.' };
  const percent = Math.round(Number(fd.get('percent')));
  if (!(percent >= 1 && percent <= 90)) return { error: 'Discount must be 1–90%.' };
  const maxUses = Math.max(0, Math.round(Number(fd.get('maxUses')) || 0));
  const exp = String(fd.get('expiresAt') ?? '');
  const expiresAt = exp ? new Date(`${exp}T23:59:59+01:00`) : null;
  try {
    await prisma.coupon.create({ data: { storeId: s.store.id, code, percent, maxUses, expiresAt } });
  } catch {
    return { error: 'You already have a coupon with that code.' };
  }
  done();
  return { ok: `Coupon ${code} created.` };
}

export async function toggleCoupon(fd: FormData) {
  const { store } = await requireSeller();
  await prisma.coupon.updateMany({ where: { id: String(fd.get('id')), storeId: store.id }, data: { active: fd.get('active') === 'true' } });
  done();
}

export async function deleteCoupon(fd: FormData) {
  const { store } = await requireSeller();
  await prisma.coupon.deleteMany({ where: { id: String(fd.get('id')), storeId: store.id } });
  done();
}

// ── Bulk price change ────────────────────────────────

/** Change many prices at once: raise/lower by a %, or set one price. Optional: only one category. */
export async function bulkPrice(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const mode = String(fd.get('mode'));
  const value = Number(fd.get('value'));
  if (!Number.isFinite(value) || value === 0) return { error: 'Enter a number.' };
  const categoryId = String(fd.get('categoryId') ?? '') || undefined;
  const listings = await prisma.listing.findMany({ where: { storeId: s.store.id, ...(categoryId ? { categoryId } : {}) }, select: { id: true, price: true } });
  if (!listings.length) return { error: 'No products to change.' };
  const next = (price: number) => {
    if (mode === 'set') return kobo(value);
    if (mode === 'amount') return price + kobo(value);
    return Math.round(price * (1 + value / 100));
  };
  if (listings.some((l) => next(l.price) < 100)) return { error: 'That would make a price lower than ₦1.' };
  await prisma.$transaction(listings.map((l) => prisma.listing.update({ where: { id: l.id }, data: { price: next(l.price) } })));
  alertSaved(listings.filter((l) => next(l.price) < l.price), 'price');
  await logActivity({ storeId: s.store.id, actor: 'seller', actorName: s.store.name, action: 'product.bulkprice', detail: `${s.store.name} changed ${listings.length} prices at once.` });
  done();
  return { ok: `Updated ${listings.length} price${listings.length === 1 ? '' : 's'}.` };
}

// ── Reviews ──────────────────────────────────────────

export async function toggleReview(fd: FormData) {
  const { store } = await requireSeller();
  await prisma.review.updateMany({ where: { id: String(fd.get('id')), storeId: store.id }, data: { hidden: fd.get('hidden') === 'true' } });
  done();
}

/* ───────── Flash deals ───────── */

function dealInput(fd: FormData) {
  const percent = Math.round(Number(fd.get('percent')));
  const hours = Math.round(Number(fd.get('hours')));
  if (!(percent >= 5 && percent <= 90)) return { error: 'Choose a discount between 5% and 90%.' } as const;
  if (!(hours >= 1 && hours <= 72)) return { error: 'Choose how long the deal runs (1 hour to 3 days).' } as const;
  return { percent, endsAt: new Date(Date.now() + hours * 3_600_000) } as const;
}

/** Seller: put one of their products on a flash deal (shown with a countdown on the home page). */
export async function startDeal(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const d = dealInput(fd);
  if ('error' in d) return { error: d.error };
  const before = await prisma.listing.findFirst({ where: { id: String(fd.get('id')), storeId: store.id }, select: { id: true, price: true, dealPercent: true, dealEndsAt: true } });
  const r = await prisma.listing.updateMany({ where: { id: String(fd.get('id')), storeId: store.id }, data: { dealPercent: d.percent, dealEndsAt: d.endsAt } });
  if (!r.count) return { error: 'Product not found.' };
  if (before) alertSaved([{ id: before.id, price: livePrice(before) }], 'deal');
  done();
  return { ok: `Deal live: ${d.percent}% off. It shows in “Deals ending soon”.` };
}

export async function endDeal(fd: FormData) {
  const { store } = await requireSeller();
  await prisma.listing.updateMany({ where: { id: String(fd.get('id')), storeId: store.id }, data: { dealPercent: 0, dealEndsAt: null } });
  done();
}

/* ───────── ✔ Verified seller ───────── */

const ID_TYPES = ['NIN slip or card', "Driver's licence", 'International passport', "Voter's card"];

export async function requestVerification(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  if (store.verified) return { error: 'Your store is already verified.' };
  if (await prisma.verification.findFirst({ where: { storeId: store.id, status: 'PENDING' }, select: { id: true } })) return { error: 'You already sent a request. The admin will check it soon.' };
  const fullName = String(fd.get('fullName') ?? '').trim().slice(0, 80);
  const phone = String(fd.get('phone') ?? '').replace(/[^\d+]/g, '').slice(0, 20);
  const idType = String(fd.get('idType') ?? '');
  const note = String(fd.get('note') ?? '').trim().slice(0, 300);
  if (fullName.length < 4) return { error: 'Enter your full name as it is on your ID.' };
  if (phone.length < 10) return { error: 'Enter your WhatsApp number.' };
  if (!ID_TYPES.includes(idType)) return { error: 'Choose the type of ID.' };
  const img = await readImage(fd.get('idPhoto'), 5 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  if (!img.image) return { error: 'Add a clear photo of your ID.' };
  await prisma.verification.create({ data: { storeId: store.id, fullName, phone, idType, note, idPhoto: img.image.data, idPhotoType: img.image.type } });
  notifyAdmins({ title: '✔ Verification request', body: `${store.name} sent their ID to get verified.`, url: '/admin/verification', tag: 'verification' });
  done();
  return { ok: 'Sent! The admin will check it and you’ll get the badge once approved.' };
}
