'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Plan } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { naira } from '@/lib/format';
import { readImage } from '@/lib/image';
import { hasPlan, isLive, PLANS } from '@/lib/plans';
import { bulkRows, singleRows } from '@/lib/pool';
import { approveCheckout, approveDeposit, BuyError, rejectCheckout } from '@/lib/purchase';
import { getSettings } from '@/lib/settings';
import { cleanDomain } from '@/lib/store';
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
  done();
  return { ok: 'Payment sent for approval. Your store opens as soon as the admin confirms it.' };
}

// ── Commission (the site's cut of each sale) ─────────

export async function submitCommissionPayment(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const amount = kobo(Number(fd.get('amount')));
  if (!Number.isFinite(amount) || amount < 100) return { error: 'Enter the amount you sent.' };
  const senderName = String(fd.get('senderName') ?? '').trim().slice(0, 80);
  if (senderName.length < 2) return { error: 'Enter the name on the account you paid from.' };
  const img = await readImage(fd.get('proof'), 5 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  if (!img.image) return { error: 'Upload a screenshot of your transfer receipt.' };
  if (await prisma.commissionPayment.count({ where: { storeId: store.id, status: 'PENDING' } })) {
    return { error: 'You already have a commission payment waiting for approval.' };
  }
  await prisma.commissionPayment.create({
    data: {
      storeId: store.id,
      amount,
      bankAccountId: String(fd.get('bankAccountId') ?? '') || null,
      senderName,
      proof: img.image.data,
      proofType: img.image.type,
    },
  });
  done();
  return { ok: 'Payment sent for approval. Your balance updates once the admin confirms it.' };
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
  const data: Record<string, unknown> = { ...parsed.data };
  if (hasPlan(store.plan, 'STANDARD')) {
    const pct = Number(fd.get('referralPercent'));
    const min = Number(fd.get('referralMinDeposit'));
    if (Number.isFinite(pct)) data.referralPercent = Math.min(50, Math.max(0, Math.round(pct)));
    if (Number.isFinite(min)) data.referralMinDeposit = kobo(Math.max(0, min));
  }
  await prisma.store.update({ where: { id: store.id }, data });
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
  done();
  return { ok: `Product “${title}” created. Now add logs to it in the logs pool.` };
}

export async function editListing(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const id = String(fd.get('id') ?? '');
  const own = await prisma.listing.findFirst({ where: { id, storeId: s.store.id }, select: { id: true } });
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
  return prisma.listing.findFirst({ where: { id, storeId }, select: { id: true } });
}

export async function addCredential(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const listing = await ownListing(s.store.id, fd);
  if (!listing) return { error: 'Choose which product these logs belong to.' };
  const r = singleRows(fd);
  if ('error' in r) return r;
  await prisma.credential.createMany({ data: r.rows.map((row) => ({ ...row, storeId: s.store.id, listingId: listing.id })) });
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
  if (r.rows.length) await prisma.credential.createMany({ data: r.rows.map((row) => ({ ...row, storeId: s.store.id, listingId: listing.id })) });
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

// ── Orders & payments ────────────────────────────────

export async function reviewCheckout(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller();
  if ('error' in s) return s;
  const id = String(fd.get('id'));
  try {
    if (fd.get('decision') === 'approve') {
      await approveCheckout(id, s.store.id);
      done();
      return { ok: 'Payment confirmed. The customer can now see their logs.' };
    }
    await rejectCheckout(id, s.store.id, String(fd.get('reason') ?? ''));
    done();
    return { ok: 'Checkout rejected and the logs went back to the pool.' };
  } catch (e) {
    return { error: e instanceof BuyError ? e.message : 'Something went wrong. Try again.' };
  }
}

export async function reviewDeposit(_: FormState, fd: FormData): Promise<FormState> {
  const s = await liveSeller('STANDARD');
  if ('error' in s) return s;
  const id = String(fd.get('id'));
  if (fd.get('decision') === 'reject') {
    const r = await prisma.deposit.updateMany({
      where: { id, storeId: s.store.id, status: 'PENDING' },
      data: { status: 'REJECTED', reviewNote: String(fd.get('note') ?? '').slice(0, 300), reviewedAt: new Date() },
    });
    done();
    return r.count ? { ok: 'Top-up rejected.' } : { error: 'This top-up was already handled.' };
  }
  const amount = kobo(Number(fd.get('amount')));
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Enter the amount you received.' };
  try {
    await approveDeposit(id, s.store, amount);
    done();
    return { ok: `Credited ${naira(amount)} to the customer's wallet.` };
  } catch (e) {
    return { error: e instanceof BuyError ? e.message : 'Something went wrong. Try again.' };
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
      const r = await tx.customer.updateMany({
        where: { id, storeId: s.store.id, ...(amount < 0 ? { balance: { gte: -amount } } : {}) },
        data: { balance: { increment: amount } },
      });
      if (!r.count) throw new BuyError('Not enough balance to remove that much.');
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
    where: { id: String(fd.get('id')), storeId: store.id },
    data: { banned, ...(banned ? { sessionVersion: { increment: 1 } } : {}) },
  });
  done();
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
