import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from './db';
import { sha256 } from './crypto';
import { features } from './plans';
import { rateLimit } from './ratelimit';

/** Reseller API (Pro stores): "Authorization: Bearer shk_…" → the customer and their store. */
export async function apiAuth(req: NextRequest) {
  const key = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!key) return { error: NextResponse.json({ error: 'Missing API key.' }, { status: 401 }) };
  const row = await prisma.storeApiKey.findUnique({ where: { keyHash: sha256(key) }, include: { customer: true, store: true } });
  if (!row || row.revokedAt || row.customer.banned) return { error: NextResponse.json({ error: 'Invalid API key.' }, { status: 401 }) };
  if (!features(row.store).api) return { error: NextResponse.json({ error: 'This store’s API is not active.' }, { status: 403 }) };
  if (!rateLimit(`api:${row.id}`, 120, 60 * 1000)) return { error: NextResponse.json({ error: 'Too many requests.' }, { status: 429 }) };
  prisma.storeApiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { customer: row.customer, store: row.store };
}

export const toNaira = (kobo: number) => kobo / 100;
