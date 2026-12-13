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
import { features } from '@/lib/plans';
import { originFrom, startPayment } from '@/lib/payments';
import { BuyError, buyWithWallet, completeCheckout, startCheckout } from '@/lib/purchase';
import { refreshReportBlock } from '@/lib/reports';
import { rateLimit } from '@/lib/ratelimit';
import { logActivity } from '@/lib/activity';
import { setWelcome } from '@/lib/welcome';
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
  return s.startsWith(base + '/') && /^\/(?![\/\\])[^\\\s]*$/.test(s) ? s : null;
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
  if (fd.get('confirmPassword') !== null && String(fd.get('confirmPassword')) !== password) return { error: 'The two passwords don’t match. Type them again.' };
  if (email.endsWith('.invalid')) return { error: 'Enter a valid email.' };
  // Someone the admin blocked can't come back through another store with the same email
  if (await prisma.customer.findFirst({ where: { email, banned: true, blockedByAdmin: true }, select: { id: true } })) {
    return { error: 'This email has been blocked. Contact support if you think this is a mistake.' };
  }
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
  await setWelcome({ kind: 'customer-signup', name, place: s.store.name });
  redirect(safeNext(fd.get('next'), s.base) ?? `${s.base}/account`);
}

export async function customerLogin(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  if (!rateLimit(`clogin:${await ip()}`, 20, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes.' };
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const c = await prisma.customer.findUnique({ where: { storeId_email: { storeId: s.store.id, email } } });
  if (c?.lockedUntil && c.lockedUntil > new Date()) return { error: 'Too many wrong passwords. Try again in 15 minutes.' };
  const ok = c && !c.resellerId && c.passwordHash.startsWith('$2') ? await bcrypt.compare(String(fd.get('password') ?? ''), c.passwordHash) : false;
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
  if (c.banned) return { error: c.blockedByAdmin ? `This account has been blocked by the site admin${c.blockReason ? `: ${c.blockReason}` : ''}. Contact support if you think this is a mistake.` : `This account has been blocked by the store${c.blockReason ? `: ${c.blockReason}` : ''}.` };
  if (c.failedLogins || c.lockedUntil) await prisma.customer.update({ where: { id: c.id }, data: { failedLogins: 0, lockedUntil: null } });
  await createCustomerSession(c, fd.get('remember') === 'on');
  await setWelcome({ kind: 'login', name: c.name, place: s.store.name });
  redirect(safeNext(fd.get('next'), s.base) ?? `${s.base}/account`);
}

export async function customerLogout(fd: FormData) {
  const s = await storeOf(fd);
  if (!s) redirect('/');
  await destroyCustomerSession(s.store.id);
  redirect(s.base || '/');
}

/** Gives back the logins held for a checkout that couldn't go to payment. */
async function releaseCheckout(id: string) {
  await prisma.$transaction([
    prisma.credential.updateMany({ where: { checkoutId: id, status: 'RESERVED' }, data: { status: 'AVAILABLE', checkoutId: null } }),
    prisma.checkout.update({ where: { id }, data: { status: 'EXPIRED' } }),
  ]);
}

/** "Buy": wallet stores can pay from the wallet; everyone can pay online with Flutterwave or Paystack. */
export async function buy(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const f = features(s.store);
  if (!f.live) return { error: 'This store is closed at the moment.' };
  const customer = await getCustomer(s.store.id);
  const listingId = String(fd.get('listingId') ?? '');
  if (!customer) redirect(`${s.base}/login?next=${encodeURIComponent(`${s.base}/p/${listingId}`)}`);
  const quantity = Math.round(Number(fd.get('quantity')) || 1);
  const coupon = String(fd.get('coupon') ?? '');
  const method = String(fd.get('method') ?? '');

  let target: string;
  try {
    if (method === 'WALLET') {
      const r = await buyWithWallet({ store: s.store, customerId: customer.id, listingId, quantity, coupon });
      await logActivity({ storeId: s.store.id, actor: 'customer', actorName: customer.name, action: 'order.paid', detail: `${customer.name} bought ${quantity} × ${r.title} from ${s.store.name} (wallet).` });
      target = `${s.base}/account?tab=orders&bought=1`;
    } else {
      const provider = method === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE';
      const c = await startCheckout({ store: s.store, customerId: customer.id, listingId, quantity, coupon });
      const listing = await prisma.listing.findUnique({ where: { id: listingId }, select: { title: true } });
      const pay = await startPayment({
        provider,
        purpose: 'CHECKOUT',
        amount: c.amount,
        email: customer.email,
        name: customer.name,
        origin: originFrom(await headers()),
        returnTo: `${s.base}/checkout/${c.reference}`,
        storeId: s.store.id,
        customerId: customer.id,
        checkoutId: c.id,
        description: `${quantity} × ${listing?.title ?? 'product'} from ${s.store.name}`,
      });
      if ('error' in pay) {
        await releaseCheckout(c.id);
        return { error: pay.error };
      }
      target = pay.url;
    }
  } catch (e) {
    return { error: e instanceof BuyError ? e.message : 'Something went wrong. Please try again.' };
  }
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  redirect(target);
}

/** "Pay" again for a checkout that is still waiting (e.g. the payer closed the payment page). */
export async function payCheckout(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  const c = await prisma.checkout.findFirst({ where: { reference: String(fd.get('reference') ?? ''), customerId: customer.id, storeId: s.store.id }, include: { listing: { select: { title: true } } } });
  if (!c || c.status !== 'AWAITING_PAYMENT' || c.expiresAt < new Date()) return { error: 'This checkout has ended. Start a new order.' };
  const pay = await startPayment({
    provider: fd.get('method') === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE',
    purpose: 'CHECKOUT',
    amount: c.amount,
    email: customer.email,
    name: customer.name,
    origin: originFrom(await headers()),
    returnTo: `${s.base}/checkout/${c.reference}`,
    storeId: s.store.id,
    customerId: customer.id,
    checkoutId: c.id,
    description: `${c.quantity} × ${c.listing.title} from ${s.store.name}`,
  });
  if ('error' in pay) return { error: pay.error };
  redirect(pay.url);
}

/** Pay a waiting checkout from the wallet: instant, no payment page. */
export async function payCheckoutFromWallet(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  if (!rateLimit(`walletpay:${customer.id}`, 20, 60 * 1000)) return { error: 'Please wait a moment and try again.' };
  const c = await prisma.checkout.findFirst({ where: { reference: String(fd.get('reference') ?? ''), customerId: customer.id, storeId: s.store.id } });
  if (!c || c.status !== 'AWAITING_PAYMENT' || c.expiresAt < new Date()) return { error: 'This checkout has ended. Start a new order.' };
  const paid = await prisma.$transaction(async (tx) => {
    const r = await tx.customer.updateMany({ where: { id: customer.walletOwnerId ?? customer.id, balance: { gte: c.amount } }, data: { balance: { decrement: c.amount } } });
    if (!r.count) return false;
    await tx.walletTx.create({ data: { storeId: s.store.id, customerId: customer.id, type: 'PURCHASE', amount: -c.amount, description: `Order ${c.reference}` } });
    return true;
  });
  if (!paid) return { error: 'Your wallet balance is too low. Top up first or pay online.' };
  const r = await completeCheckout(c.id);
  if (r === 'done') {
    // Paid another way at the same moment: give the wallet money back
    await prisma.$transaction([
      prisma.customer.update({ where: { id: customer.walletOwnerId ?? customer.id }, data: { balance: { increment: c.amount } } }),
      prisma.walletTx.create({ data: { storeId: s.store.id, customerId: customer.id, type: 'REFUND', amount: c.amount, description: `Order ${c.reference} was already paid` } }),
    ]);
  }
  revalidatePath(`${s.base}/account`);
  redirect(`${s.base}/checkout/${c.reference}`);
}

/** Wallet top-up through Flutterwave or Paystack (3-month & yearly stores). Credited instantly once paid. */
export async function startTopup(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  if (!features(s.store).wallet) return { error: 'This store does not use wallets.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  const amount = Math.round(Number(fd.get('amount')) * 100);
  if (!Number.isFinite(amount) || amount < 10000) return { error: 'Enter at least ₦100.' };
  if (amount > 1_000_000_00) return { error: 'The most you can add at once is ₦1,000,000.' };
  const pay = await startPayment({
    provider: fd.get('method') === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE',
    purpose: 'TOPUP',
    amount,
    email: customer.email,
    name: customer.name,
    origin: originFrom(await headers()),
    returnTo: `${s.base}/account?tab=wallet`,
    storeId: s.store.id,
    customerId: customer.id,
    description: `Wallet top-up at ${s.store.name}`,
  });
  if ('error' in pay) return { error: pay.error };
  redirect(pay.url);
}

/** A customer reports the store. Too many reports pause the store until the seller pays a fee. */
export async function reportStore(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in to report this store.' };
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 60);
  if (!reason) return { error: 'Choose a reason.' };
  const details = String(fd.get('details') ?? '').trim().slice(0, 1000);
  // Only customers who actually bought here can report, so nobody can pause a store with fake accounts.
  const bought = await prisma.order.count({ where: { storeId: s.store.id, customerId: customer.id } });
  if (!bought) return { error: 'Only customers who have bought from this store can report it. Contact the seller or the site admin instead.' };
  const recent = await prisma.report.count({ where: { storeId: s.store.id, customerId: customer.id, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) } } });
  if (recent) return { error: 'You already reported this store this week. The admin is looking into it.' };
  await prisma.report.create({ data: { storeId: s.store.id, customerId: customer.id, reason, details } });
  await logActivity({ storeId: s.store.id, actor: 'customer', actorName: customer.name, action: 'store.reported', detail: `${customer.name} reported ${s.store.name}: ${reason}.` });
  await refreshReportBlock(s.store.id);
  return { ok: 'Thanks. Your report was sent to the site admin.' };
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

/** A customer rates a product they bought (one review per product; sending again updates it). */
export async function submitReview(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) return { error: 'Log in again.' };
  const listingId = String(fd.get('listingId') ?? '');
  const bought = await prisma.order.count({ where: { customerId: customer.id, listingId } });
  if (!bought) return { error: 'You can only review products you bought.' };
  const rating = Math.round(Number(fd.get('rating')));
  if (!(rating >= 1 && rating <= 5)) return { error: 'Pick 1 to 5 stars.' };
  const comment = String(fd.get('comment') ?? '').trim().slice(0, 500);
  await prisma.review.upsert({
    where: { customerId_listingId: { customerId: customer.id, listingId } },
    create: { storeId: s.store.id, listingId, customerId: customer.id, rating, comment },
    update: { rating, comment },
  });
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  return { ok: 'Thanks for your review!' };
}
