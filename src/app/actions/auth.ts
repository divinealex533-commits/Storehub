'use server';

import bcrypt from 'bcryptjs';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { createSession, requireUser } from '@/lib/auth';
import { decrypt, encrypt } from '@/lib/crypto';
import { signTwoFactor, TWO_FACTOR_COOKIE, verifyTwoFactor } from '@/lib/session';
import { newTotpSecret, verifyTotp } from '@/lib/totp';
import { rateLimit } from '@/lib/ratelimit';
import { uniqueSlug } from '@/lib/store';
import { logActivity } from '@/lib/activity';
import { setWelcome } from '@/lib/welcome';
import { createCustomerSession } from '@/lib/customerAuth';
import { buyerStore } from '@/lib/buyerStore';
import type { FormState } from './types';

async function ip() {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
}

const safeNext = (v: FormDataEntryValue | null) => {
  const s = String(v ?? '');
  return /^\/(?![\/\\])[^\\\s]*$/.test(s) ? s : null;
};

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(60),
  storeName: z.string().trim().min(2, 'Give your store a name.').max(40, 'Keep the store name under 40 characters.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email.'),
  phone: z.string().trim().min(7, 'Enter your WhatsApp number.').max(20),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
});

export async function sellerSignup(_: FormState, fd: FormData): Promise<FormState> {
  if (!rateLimit(`signup:${await ip()}`, 5, 60 * 60 * 1000)) return { error: 'Too many sign-ups from this network. Try again later.' };
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { name, storeName, email, phone, password } = parsed.data;
  if (fd.get('confirmPassword') !== null && String(fd.get('confirmPassword')) !== password) return { error: 'The two passwords don’t match. Type them again.' };

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return { error: 'An account with this email already exists. Log in instead.' };

  const slug = await uniqueSlug(storeName);
  const user = await prisma.user.create({
    data: {
      name,
      email,
      phone,
      passwordHash: await bcrypt.hash(password, 12),
      store: { create: { name: storeName, slug, whatsapp: phone } },
    },
    include: { store: { select: { id: true } } },
  });
  await logActivity({ storeId: user.store?.id, actor: 'seller', actorName: name, action: 'seller.signup', detail: `${name} signed up and opened “${storeName}”.` });
  await createSession(user, true);
  await setWelcome({ kind: 'seller-signup', name, place: storeName });
  redirect('/dashboard/subscribe?welcome=1');
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  if (!rateLimit(`login:${await ip()}`, 20, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes and try again.' };

  const user = await prisma.user.findUnique({ where: { email } });
  // Not a seller/admin email? It may be a buyer who signed up on the main site: log them in there.
  if (!user) return buyerLogin(email, password, fd.get('remember') === 'on');
  if (user?.lockedUntil && user.lockedUntil > new Date()) return { error: 'Too many wrong passwords. Try again in 15 minutes.' };
  const ok = user && user.passwordHash.startsWith('$2') ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !ok) {
    if (user) {
      const failed = user.failedLogins + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: failed >= 8 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : { failedLogins: failed },
      });
    }
    return { error: 'Wrong email or password.' };
  }
  if (user.banned) return { error: 'This account has been suspended. Contact support.' };

  // Two-step login: the password was right, now ask for the authenticator code.
  if (user.totpEnabled && user.totpSecret) {
    const token = await signTwoFactor({ uid: user.id, sv: user.sessionVersion, remember: fd.get('remember') === 'on', next: safeNext(fd.get('next')) });
    (await cookies()).set(TWO_FACTOR_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 600 });
    redirect('/login/verify');
  }
  if (user.failedLogins || user.lockedUntil) await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });

  await createSession(user, fd.get('remember') === 'on');
  await setWelcome({ kind: 'login', name: user.name });
  redirect(safeNext(fd.get('next')) ?? homeOf(user.role));
}

/** Buyer account in the site's own store, logged in from the main login page. */
async function buyerLogin(email: string, password: string, remember: boolean): Promise<FormState> {
  const shop = await buyerStore();
  const c = shop ? await prisma.customer.findUnique({ where: { storeId_email: { storeId: shop.id, email } } }) : null;
  if (!shop || !c || c.resellerId) return { error: 'Wrong email or password.' };
  if (c.lockedUntil && c.lockedUntil > new Date()) return { error: 'Too many wrong passwords. Try again in 15 minutes.' };
  const ok = c.passwordHash.startsWith('$2') ? await bcrypt.compare(password, c.passwordHash) : false;
  if (!ok) {
    const failed = c.failedLogins + 1;
    await prisma.customer.update({ where: { id: c.id }, data: failed >= 8 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : { failedLogins: failed } });
    return { error: 'Wrong email or password.' };
  }
  if (c.banned) return { error: `This account has been blocked${c.blockReason ? `: ${c.blockReason}` : ''}. Contact support if you think this is a mistake.` };
  if (c.failedLogins || c.lockedUntil) await prisma.customer.update({ where: { id: c.id }, data: { failedLogins: 0, lockedUntil: null } });
  await createCustomerSession(c, remember);
  await setWelcome({ kind: 'login', name: c.name });
  redirect(`/s/${shop.slug}/account`);
}

const homeOf = (role: string) => (role === 'ADMIN' ? '/admin' : role === 'RESELLER' ? '/reseller' : '/dashboard');

function totpSecretOf(user: { totpSecret: string | null }) {
  try {
    return user.totpSecret ? decrypt(user.totpSecret) : null;
  } catch {
    return null;
  }
}

/** Step 2 of logging in: the 6-digit code from the authenticator app. */
export async function verifyLoginCode(_: FormState, fd: FormData): Promise<FormState> {
  if (!rateLimit(`2fa:${await ip()}`, 10, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes and try again.' };
  const jar = await cookies();
  const pending = await verifyTwoFactor(jar.get(TWO_FACTOR_COOKIE)?.value);
  if (!pending) return { error: 'That took too long. Go back and log in again.' };
  const user = await prisma.user.findUnique({ where: { id: pending.uid } });
  if (!user || user.banned || user.sessionVersion !== pending.sv || !user.totpEnabled) return { error: 'Please log in again.' };
  if (user.lockedUntil && user.lockedUntil > new Date()) return { error: 'Too many wrong codes. Try again in 15 minutes.' };
  const secret = totpSecretOf(user);
  const step = secret ? verifyTotp(secret, String(fd.get('code') ?? ''), user.totpLastStep) : null;
  if (step === null) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({ where: { id: user.id }, data: failed >= 5 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : { failedLogins: failed } });
    return { error: 'Wrong code. Check your authenticator app and try again.' };
  }
  // Mark the code used (only if nobody used a newer one at the same moment)
  const used = await prisma.user.updateMany({ where: { id: user.id, totpLastStep: { lt: step } }, data: { totpLastStep: step, failedLogins: 0, lockedUntil: null } });
  if (!used.count) return { error: 'That code was already used. Wait for the next one.' };
  jar.delete(TWO_FACTOR_COOKIE);
  await createSession(user, pending.remember);
  await setWelcome({ kind: 'login', name: user.name });
  await logActivity({ actor: user.role === 'ADMIN' ? 'admin' : 'seller', actorName: user.name, action: 'login.2fa', detail: `${user.name} logged in with two-step login.` });
  redirect(pending.next ?? homeOf(user.role));
}

/* ───────── Turning two-step login on and off (from the admin Security page) ───────── */

/** Makes a new secret to scan. It only starts being required after a code is confirmed. */
export async function startTwoFactorSetup(_: FormState, _fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.totpEnabled) return { error: 'Two-step login is already on.' };
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encrypt(newTotpSecret()), totpLastStep: 0 } });
  revalidatePath('/', 'layout');
  return { ok: 'Scan the QR code below with your authenticator app.' };
}

export async function confirmTwoFactorSetup(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.totpEnabled) return { error: 'Two-step login is already on.' };
  if (!rateLimit(`2fa-setup:${user.id}`, 10, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes.' };
  const secret = totpSecretOf(user);
  if (!secret) return { error: 'Press “Set up two-step login” first.' };
  const step = verifyTotp(secret, String(fd.get('code') ?? ''), 0);
  if (step === null) return { error: 'That code doesn’t match. Make sure your phone’s time is set automatically, then try the newest code.' };
  // Turning it on logs out every other device, then keeps you logged in here.
  const updated = await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true, totpLastStep: step, sessionVersion: { increment: 1 } } });
  await createSession(updated, true);
  await logActivity({ actor: 'admin', actorName: user.name, action: 'security.2fa_on', detail: `${user.name} turned on two-step login.` });
  revalidatePath('/', 'layout');
  return { ok: 'Two-step login is on. You’ll be asked for a code every time you log in.' };
}

export async function cancelTwoFactorSetup(_: FormState, _fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.totpEnabled) return { error: 'Two-step login is on. Use “Turn off” instead.' };
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: null } });
  revalidatePath('/', 'layout');
  return { ok: 'Setup cancelled.' };
}

export async function disableTwoFactor(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.totpEnabled) return { error: 'Two-step login is already off.' };
  if (!rateLimit(`2fa-off:${user.id}`, 5, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes.' };
  const passwordOk = user.passwordHash.startsWith('$2') && (await bcrypt.compare(String(fd.get('password') ?? ''), user.passwordHash));
  const secret = totpSecretOf(user);
  const step = secret ? verifyTotp(secret, String(fd.get('code') ?? ''), user.totpLastStep) : null;
  if (!passwordOk || step === null) return { error: 'Wrong password or code.' };
  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: null, totpLastStep: 0 } });
  await logActivity({ actor: 'admin', actorName: user.name, action: 'security.2fa_off', detail: `${user.name} turned off two-step login.` });
  revalidatePath('/', 'layout');
  return { ok: 'Two-step login is off.' };
}

const resellerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name or business name.').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email.'),
  phone: z.string().trim().min(7, 'Enter your WhatsApp number.').max(20),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
});

/** Sign up for the marketplace API (reseller account). */
export async function resellerSignup(_: FormState, fd: FormData): Promise<FormState> {
  if (!rateLimit(`rsignup:${await ip()}`, 5, 60 * 60 * 1000)) return { error: 'Too many sign-ups from this network. Try again later.' };
  const parsed = resellerSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { name, email, phone, password } = parsed.data;
  if (fd.get('confirmPassword') !== null && String(fd.get('confirmPassword')) !== password) return { error: 'The two passwords don’t match. Type them again.' };
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return { error: 'An account with this email already exists. Log in instead.' };
  const user = await prisma.user.create({ data: { name, email, phone, role: 'RESELLER', passwordHash: await bcrypt.hash(password, 12) } });
  await logActivity({ actor: 'customer', actorName: name, action: 'reseller.signup', detail: `${name} signed up for the marketplace API.` });
  await createSession(user, true);
  await setWelcome({ kind: 'reseller-signup', name });
  redirect('/reseller?welcome=1');
}
