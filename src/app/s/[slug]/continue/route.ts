import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { storeFromParam } from '@/lib/store';
import { features } from '@/lib/plans';
import { mainSiteBuyer } from '@/lib/buyerStore';
import { createCustomerSession } from '@/lib/customerAuth';

export const dynamic = 'force-dynamic';

/**
 * "Continue as …": a buyer logged in on the main site gets an account in this store in one tap,
 * sharing their main wallet. POST only, from our own pages (a cross-site form can't do it: the
 * main-site login cookie isn't sent on cross-site POSTs).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const base = `/s/${slug}`;
  const fd = await req.formData().catch(() => null);
  const nextRaw = String(fd?.get('next') ?? '');
  const next = nextRaw.startsWith(base + '/') && /^\/(?![\/\\])[^\\\s]*$/.test(nextRaw) ? nextRaw : `${base}/account`;
  const to = (path: string) => NextResponse.redirect(new URL(path, req.url), 303);

  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    if (!origin || !host || new URL(origin).host !== host) return to(`${base}/login`);
  } catch {
    return to(`${base}/login`);
  }

  const store = await storeFromParam(slug);
  if (!store || !features(store).live) return to('/');
  const main = await mainSiteBuyer();
  if (!main) return to(`${base}/login?next=${encodeURIComponent(next)}`);
  const m = main.customer;

  if (store.id === main.shop.id) return to(next);
  const existing = await prisma.customer.findUnique({ where: { storeId_email: { storeId: store.id, email: m.email } } });
  if (existing) {
    // Never take over an account someone made here separately (emails aren't verified)
    if (existing.walletOwnerId !== m.id || existing.banned) return to(`${base}/login?next=${encodeURIComponent(next)}&have=1`);
    await createCustomerSession(existing, true);
    return to(next);
  }
  let code = crypto.randomBytes(4).toString('hex').toUpperCase();
  while (await prisma.customer.findUnique({ where: { referralCode: code }, select: { id: true } })) code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const c = await prisma.customer.create({
    data: { storeId: store.id, name: m.name, email: m.email, passwordHash: m.passwordHash, referralCode: code, walletOwnerId: m.id },
  });
  await createCustomerSession(c, true);
  return to(next);
}
