import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';
import { apiError, apiOk, ngn, resellerAuth } from '@/lib/resellerApi';

export const dynamic = 'force-dynamic';

/** GET /api/v1/orders/:id — one of your purchases, with its login. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  const { id } = await params;
  const o = await prisma.order.findFirst({
    where: { id, source: 'api', customer: { resellerId: auth.user.id } },
    include: { listing: { select: { id: true, title: true } }, store: { select: { name: true } }, credential: { select: { login: true, secretEnc: true } } },
  });
  if (!o) return apiError(404, 'not_found', 'Order not found.');
  let secret: { password: string | null; details: string };
  try {
    const s = decryptSecret(o.credential.secretEnc);
    secret = { password: s.password, details: s.notes ?? '' };
  } catch {
    secret = { password: null, details: 'Could not read this item. Contact support.' };
  }
  return apiOk({ order: { id: o.id, created_at: o.createdAt, product: o.listing, store: o.store.name, price: ngn(o.amount), login: o.credential.login, ...secret } });
}
