'use server';

import bcrypt from 'bcryptjs';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { createSession } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { uniqueSlug } from '@/lib/store';
import { logActivity } from '@/lib/activity';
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
  redirect('/dashboard/subscribe?welcome=1');
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  if (!rateLimit(`login:${await ip()}`, 20, 15 * 60 * 1000)) return { error: 'Too many attempts. Wait a few minutes and try again.' };

  const user = await prisma.user.findUnique({ where: { email } });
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
  if (user.failedLogins || user.lockedUntil) await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });

  await createSession(user, fd.get('remember') === 'on');
  redirect(safeNext(fd.get('next')) ?? (user.role === 'ADMIN' ? '/admin' : user.role === 'RESELLER' ? '/reseller' : '/dashboard'));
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
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return { error: 'An account with this email already exists. Log in instead.' };
  const user = await prisma.user.create({ data: { name, email, phone, role: 'RESELLER', passwordHash: await bcrypt.hash(password, 12) } });
  await logActivity({ actor: 'customer', actorName: name, action: 'reseller.signup', detail: `${name} signed up for the marketplace API.` });
  await createSession(user, true);
  redirect('/reseller?welcome=1');
}
