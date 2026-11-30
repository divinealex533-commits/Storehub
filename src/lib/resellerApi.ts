import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from './db';
import { sha256 } from './crypto';
import { rateLimit } from './ratelimit';

/**
 * Marketplace API (/api/v1). Header: "Authorization: Bearer sk_live_…".
 * Keys work only after the admin approves them. Money is returned in naira (2 decimals).
 */

export const ngn = (kobo: number) => Math.round(kobo) / 100;

export function apiError(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function apiOk(data: Record<string, unknown>, status = 200) {
  return NextResponse.json({ ok: true, ...data }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function resellerAuth(req: NextRequest) {
  const key = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || req.headers.get('x-api-key')?.trim();
  if (!key) return { error: apiError(401, 'missing_key', 'Send your API key as "Authorization: Bearer <key>".') };
  const row = await prisma.apiKey.findUnique({ where: { keyHash: sha256(key) }, include: { user: true } });
  if (!row || row.revokedAt || row.rejectedAt) return { error: apiError(401, 'invalid_key', 'This API key is not valid.') };
  if (!row.approved) return { error: apiError(403, 'key_pending', 'This API key is waiting for admin approval.') };
  if (row.user.banned || row.user.role !== 'RESELLER') return { error: apiError(403, 'account_blocked', 'This account is blocked.') };
  if (!rateLimit(`v1:${row.id}`, 120, 60 * 1000)) return { error: apiError(429, 'rate_limited', 'Too many requests: max 120 per minute.') };
  prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { user: row.user };
}
