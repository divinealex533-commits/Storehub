import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import { prisma } from './db';

/** Each store has its own customer login, kept in its own cookie. */
export const customerCookie = (storeId: string) => `sh_c_${storeId}`;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET is missing or too short (use 32+ characters).');
  return new TextEncoder().encode(s);
}

export async function createCustomerSession(c: { id: string; storeId: string; sessionVersion: number }, remember: boolean) {
  const days = remember ? 30 : 1;
  const token = await new SignJWT({ cid: c.id, sid: c.storeId, sv: c.sessionVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(secret());
  const jar = await cookies();
  jar.set(customerCookie(c.storeId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...(remember ? { maxAge: days * 24 * 60 * 60 } : {}),
  });
}

export async function destroyCustomerSession(storeId: string) {
  const jar = await cookies();
  jar.delete(customerCookie(storeId));
}

/** The logged-in customer of this store, or null. */
export async function getCustomer(storeId: string) {
  const jar = await cookies();
  const token = jar.get(customerCookie(storeId))?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.sid !== storeId || typeof payload.cid !== 'string') return null;
    const c = await prisma.customer.findUnique({ where: { id: payload.cid } });
    if (!c || c.storeId !== storeId || c.banned || c.sessionVersion !== (payload.sv ?? 0)) return null;
    if (c.walletOwnerId) {
      // One wallet across stores: show (and check against) the main account's balance
      const owner = await prisma.customer.findUnique({ where: { id: c.walletOwnerId }, select: { balance: true, banned: true } });
      if (!owner || owner.banned) return null;
      return { ...c, balance: owner.balance };
    }
    return c;
  } catch {
    return null;
  }
}

export async function requireCustomer(storeId: string, base: string, next?: string) {
  const c = await getCustomer(storeId);
  if (!c) redirect(`${base}/login${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  return c;
}
