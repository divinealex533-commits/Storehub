import { after } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from './db';
import { decrypt, encrypt } from './crypto';
import { newVapidKeys, sendPush, type VapidKeys } from './webpush';

/** What a notification shows on the phone. `url` opens when it is tapped. */
export type PushMessage = { title: string; body: string; url?: string; tag?: string };

const KEY = 'push:vapid';
let cached: VapidKeys | null = null;

/** The site's push keys: from env if set, otherwise made once and kept (private key encrypted) in the database. */
export async function vapidKeys(): Promise<VapidKeys> {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_JWK) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateJwk: JSON.parse(process.env.VAPID_PRIVATE_JWK) };
    return cached;
  }
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  if (row) {
    const v = JSON.parse(row.value) as { publicKey: string; privateEnc: string };
    cached = { publicKey: v.publicKey, privateJwk: JSON.parse(decrypt(v.privateEnc)) };
    return cached;
  }
  const keys = newVapidKeys();
  // createMany + skipDuplicates: if two requests race, both then read the same stored keys
  await prisma.setting.createMany({ data: [{ key: KEY, value: JSON.stringify({ publicKey: keys.publicKey, privateEnc: encrypt(JSON.stringify(keys.privateJwk)) }) }], skipDuplicates: true });
  cached = null;
  return vapidKeys();
}

const subject = () => `mailto:${process.env.PUSH_CONTACT_EMAIL ?? 'admin@resellers.com'}`;

async function deliver(where: Prisma.PushSubscriptionWhereInput, msg: PushMessage, codes: (number | string)[] = [], take = 50) {
  const subs = await prisma.pushSubscription.findMany({ where, take });
  if (!subs.length) return 0;
  let ok = 0;
  const keys = await vapidKeys();
  // Big broadcasts go out 50 phones at a time
  for (let i = 0; i < subs.length; i += 50) await Promise.all(
    subs.slice(i, i + 50).map(async (s) => {
      try {
        // Customers' links are relative to their store (main site path or the store's own domain)
        const status = await sendPush(s, s.home && !/^https?:/.test(msg.url ?? '') ? { ...msg, url: s.home.replace(/\/$/, '') + (msg.url ?? '/') } : msg, keys, subject());
        codes.push(status);
        if (status >= 200 && status < 300) ok++;
        if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
      } catch (e) {
        codes.push(e instanceof Error ? e.message.slice(0, 80) : 'error');
        // A phone that can't be reached right now: try again next time.
      }
    }),
  );
  return ok;
}

/** Sends a test notification right now; returns how many phones accepted it. */
export async function sendTestPush(who: { userId: string } | { customerId: string }) {
  const codes: (number | string)[] = [];
  const customer = 'customerId' in who;
  const body = customer ? 'You’ll get alerts when your order is ready, your wallet is topped up and new stock arrives.' : 'You’ll get alerts like this for sales, payments and withdrawals.';
  const sent = await deliver(who, { title: '🔔 Notifications work!', body, url: customer ? '/account' : '/', tag: 'test' }, codes);
  return { sent, codes };
}

/** Runs after the response is sent, so notifications never slow down a sale. */
export function later(fn: () => Promise<unknown>) {
  try {
    after(() => fn().catch(() => undefined));
  } catch {
    void fn().catch(() => undefined);
  }
}

export function notifyUser(userId: string, msg: PushMessage) {
  later(() => deliver({ userId }, msg));
}

/** A store's customer (url is relative to their store, e.g. "/account?tab=orders"). */
export function notifyCustomer(customerId: string, msg: PushMessage) {
  later(() => deliver({ customerId }, msg));
}

/** Every customer of a store who turned notifications on (e.g. "new stock just arrived"). */
export function notifyStoreCustomers(storeId: string, msg: PushMessage) {
  later(() => deliver({ customer: { storeId, banned: false } }, msg, [], 500));
}

/** Announcement to everyone with notifications on (buyers, sellers or both). Returns phones reached. */
export async function broadcast(audience: 'ALL' | 'BUYERS' | 'SELLERS', msg: PushMessage) {
  const where: Prisma.PushSubscriptionWhereInput =
    audience === 'BUYERS' ? { customerId: { not: null } } : audience === 'SELLERS' ? { user: { role: 'USER' } } : { OR: [{ customerId: { not: null } }, { user: { role: { in: ['USER', 'RESELLER'] } } }] };
  return deliver(where, msg, [], 5000);
}

export function notifyAdmins(msg: PushMessage) {
  later(() => deliver({ user: { role: 'ADMIN' } }, msg));
}

export function notifyStoreOwner(storeId: string, msg: PushMessage) {
  later(async () => {
    const s = await prisma.store.findUnique({ where: { id: storeId }, select: { ownerId: true } });
    if (s) await deliver({ userId: s.ownerId }, msg);
  });
}
