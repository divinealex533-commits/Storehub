'use server';

import crypto from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireReseller } from '@/lib/auth';
import { logActivity } from '@/lib/activity';
import { sha256 } from '@/lib/crypto';
import { originFrom, startPayment } from '@/lib/payments';
import type { FormState } from './types';

/** Top up the API wallet with Flutterwave or Paystack. */
export async function resellerTopup(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireReseller();
  const amount = Math.round(Number(fd.get('amount')) * 100);
  if (!Number.isFinite(amount) || amount < 100000) return { error: 'The smallest top-up is ₦1,000.' };
  if (amount > 5_000_000_00) return { error: 'The most you can add at once is ₦5,000,000.' };
  const pay = await startPayment({
    provider: fd.get('method') === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE',
    purpose: 'RESELLER_TOPUP',
    amount,
    email: user.email,
    name: user.name,
    origin: originFrom(await headers()),
    returnTo: '/reseller',
    userId: user.id,
    description: 'API wallet top-up',
  });
  if ('error' in pay) return { error: pay.error };
  redirect(pay.url);
}

type KeyState = { error?: string; ok?: string; key?: string } | undefined;

/** Creates an API key. It's shown once, and works after the admin approves it. */
export async function createResellerKey(_: KeyState, fd: FormData): Promise<KeyState> {
  const user = await requireReseller();
  const name = String(fd.get('name') ?? '').trim().slice(0, 40) || 'My website';
  const purpose = String(fd.get('purpose') ?? '').trim().slice(0, 300);
  if (purpose.length < 5) return { error: 'Tell the admin what you’ll use the key for (e.g. your website address).' };
  if ((await prisma.apiKey.count({ where: { userId: user.id, revokedAt: null, rejectedAt: null } })) >= 5) return { error: 'You can have up to 5 keys. Revoke one first.' };
  const key = `sk_live_${crypto.randomBytes(24).toString('hex')}`;
  await prisma.apiKey.create({ data: { userId: user.id, name, purpose, prefix: key.slice(0, 14), keyHash: sha256(key) } });
  await logActivity({ actor: 'customer', actorName: user.name, action: 'apikey.requested', detail: `Reseller ${user.name} asked for an API key (“${name}”): ${purpose}` });
  revalidatePath('/reseller');
  return { ok: 'Key created. Copy it now: it won’t be shown again. It starts working once the admin approves it.', key };
}

export async function revokeResellerKey(fd: FormData) {
  const user = await requireReseller();
  await prisma.apiKey.updateMany({ where: { id: String(fd.get('id')), userId: user.id }, data: { revokedAt: new Date() } });
  revalidatePath('/reseller');
}
