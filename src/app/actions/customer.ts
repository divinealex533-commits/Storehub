'use server';

import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { createCustomerSession, destroyCustomerSession, getCustomer } from '@/lib/customerAuth';
import { sha256 } from '@/lib/crypto';
import { readImage } from '@/lib/image';
import { features } from '@/lib/plans';
import { BuyError, buyWithWallet, startCheckout } from '@/lib/purchase';
import { rateLimit } from '@/lib/ratelimit';
import type { FormState } from './types';

async function ip() {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
}

/** The store this form belongs to, plus a safe link prefix ("" on its own domain, "/s/<slug>" otherwise). */
async function storeOf(fd: FormData) {
  const store = await prisma.store.findUnique({ where: { id: String(fd.get('storeId') ?? '') } });
  if (!store) return null;
  const base = String(fd.get('base') ?? '') === '' ? '' : `/s/${store.slug}`;
  return { store, base };
}

const safeNext = (v: FormDataEntryValue | null, base: string) => {
  const s = String(v ?? '');
  return s.startsWith(base + '/') && !s.startsWith('//') ? s : null;
};

function referralCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(100),
});

export async function customerSignup(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  if (!features(s.store).live) return { error: 'This store is closed at the moment.' };
  if (!rateLimit(`csignup:${await ip()}`, 8, 60 * 60 * 1000)) return { error: 'Too many sign-ups. Try again later.' };
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { name, email, password } = parsed.data;
  if (await prisma.customer.findUnique({ where: { storeId_email: { storeId: s.store.id, email } }, select: { id: true } })) {
    return { error: 'You already have an account here. Log in instead.' };
  }
  const ref = String(fd.get('ref') ?? '').trim().toUpperCase();
  const referrer = ref ? await prisma.customer.findFirst({ where: { referralCode: ref, storeId: s.store.id }, select: { id: true } }) : null;

  let code = referralCode();
  while (await prisma.customer.findUnique({ where: { referralCode: code }, select: { id: true } })) code = referralCode();
  const c = await prisma.customer.create({
    data: { storeId: s.store.id, name, email, passwordHash: await bcrypt.hash(password, 10), referralCode: code, referredById: referrer?.id ?? null },
  });
  await createCustomerSession(c, true);
  redirect(safeNext(fd.get('next'), s.base) ?? `${s.base}/account`);
}

export async function customerLogin(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  if (!rateLimit(`clogin:${await ip()}`, 20, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes.' };
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const c = await prisma.customer.findUnique({ where: { storeId_email: { storeId: s.store.id, email } } });
  if (c?.lockedUntil && c.lockedUntil > new Date()) return { error: 'Too many wrong passwords. Try again in 15 minutes.' };
  const ok = c ? await bcrypt.compare(String(fd.get('password') ?? ''), c.passwordHash) : false;
  if (!c || !ok) {
    if (c) {
      const failed = c.failedLogins + 1;
      await prisma.customer.update({
        where: { id: c.id },
        data: failed >= 8 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : { failedLogins: failed },
      });
    }
    return { error: 'Wrong email or password.' };
  }
  if (c.banned) return { error: 'This account has been blocked by the store.' };
  if (c.failedLogins || c.lockedUntil) await prisma.customer.update({ where: { id: c.id }, data: { failedLogins: 0, lockedUntil: null } });
  await createCustomerSession(c, fd.get('remember') === 'on');
  redirect(safeNext(fd.get('next'), s.base) ?? `${s.base}/account`);
}

export async function customerLogout(fd: FormData) {
  const s = await storeOf(fd);
  if (!s) redirect('/');
  await destroyCustomerSession(s.store.id);
  redirect(s.base || '/');
}

/** "Buy": wallet stores pay instantly from balance; monthly stores go to a bank-transfer checkout. */
export async function buy(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const f = features(s.store);
  if (!f.live) return { error: 'This store is closed at the moment.' };
  const customer = await getCustomer(s.store.id);
  const listingId = String(fd.get('listingId') ?? '');
  if (!customer) redirect(`${s.base}/login?next=${encodeURIComponent(`${s.base}/p/${listingId}`)}`);
  const quantity = Math.round(Number(fd.get('quantity')) || 1);

  let target: string;
  try {
    if (f.wallet) {
      await buyWithWallet({ store: s.store, customerId: customer.id, listingId, quantity, coupon: String(fd.get('coupon') ?? '') });
      target = `${s.base}/account?bought=1`;
    } else {
      const c = await startCheckout({ storeId: s.store.id, customerId: customer.id, listingId, quantity });
      target = `${s.base}/checkout/${c.reference}`;
    }
  } catch (e) {
    return { error: e instanceof BuyError ? e.message : 'Something went wrong. Please try again.' };
  }
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  redirect(target);
}

export async function submitCheckoutProof(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  const checkout = await prisma.checkout.findFirst({ where: { reference: String(fd.get('reference') ?? ''), customerId: customer.id, storeId: s.store.id } });
  if (!checkout) return { error: 'Checkout not found.' };
  if (checkout.status !== 'AWAITING_PAYMENT') return { error: 'This checkout can no longer take a payment.' };
  if (checkout.expiresAt < new Date()) return { error: 'This checkout has expired. Start a new order.' };
  const senderName = String(fd.get('senderName') ?? '').trim().slice(0, 80);
  if (senderName.length < 2) return { error: 'Enter the name on the account you paid from.' };
  const img = await readImage(fd.get('proof'), 5 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  if (!img.image) return { error: 'Upload a screenshot of your transfer receipt.' };
  await prisma.checkout.update({
    where: { id: checkout.id },
    data: { status: 'UNDER_REVIEW', senderName, proof: img.image.data, proofType: img.image.type, paidAt: new Date() },
  });
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  return { ok: 'Receipt sent. Your logs appear in My account as soon as the seller confirms the payment.' };
}

export async function submitDeposit(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  if (!features(s.store).wallet) return { error: 'This store does not use wallets.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  const amount = Math.round(Number(fd.get('amount')) * 100);
  if (!Number.isFinite(amount) || amount < 10000) return { error: 'Enter at least ₦100.' };
  const senderName = String(fd.get('senderName') ?? '').trim().slice(0, 80);
  if (senderName.length < 2) return { error: 'Enter the name on the account you paid from.' };
  const img = await readImage(fd.get('proof'), 5 * 1024 * 1024);
  if ('error' in img) return { error: img.error };
  if (!img.image) return { error: 'Upload a screenshot of your transfer receipt.' };
  const pending = await prisma.deposit.count({ where: { customerId: customer.id, status: 'PENDING' } });
  if (pending >= 3) return { error: 'You have top-ups waiting for approval. Please wait for them first.' };
  await prisma.deposit.create({
    data: { storeId: s.store.id, customerId: customer.id, amount, senderName, proof: img.image.data, proofType: img.image.type },
  });
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  return { ok: 'Top-up sent. Your wallet is credited as soon as the seller confirms it.' };
}

type KeyState = { error?: string; ok?: string; key?: string } | undefined;

export async function createApiKey(_: KeyState, fd: FormData): Promise<KeyState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  if (!features(s.store).api) return { error: 'This store does not offer an API.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  const name = String(fd.get('name') ?? '').trim().slice(0, 40) || 'My website';
  if ((await prisma.storeApiKey.count({ where: { customerId: customer.id, revokedAt: null } })) >= 5) return { error: 'You can have up to 5 keys.' };
  const key = `shk_${crypto.randomBytes(24).toString('hex')}`;
  await prisma.storeApiKey.create({ data: { storeId: s.store.id, customerId: customer.id, name, prefix: key.slice(0, 10), keyHash: sha256(key) } });
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  return { ok: 'Key created. Copy it now: it will not be shown again.', key };
}

export async function revokeApiKey(fd: FormData) {
  const s = await storeOf(fd);
  if (!s) return;
  const customer = await getCustomer(s.store.id);
  if (!customer) return;
  await prisma.storeApiKey.updateMany({ where: { id: String(fd.get('id')), customerId: customer.id }, data: { revokedAt: new Date() } });
  revalidatePath(`/s/${s.store.slug}`, 'layout');
}
