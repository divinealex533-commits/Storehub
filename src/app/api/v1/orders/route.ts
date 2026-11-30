import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';
import { logActivity } from '@/lib/activity';
import { BuyError, buyAsReseller } from '@/lib/purchase';
import { apiError, apiOk, ngn, resellerAuth } from '@/lib/resellerApi';

export const dynamic = 'force-dynamic';

function item(c: { login: string; secretEnc: string }) {
  try {
    const s = decryptSecret(c.secretEnc);
    return { login: c.login, password: s.password, details: s.notes ?? '' };
  } catch {
    return { login: c.login, password: null, details: 'Could not read this item. Contact support.' };
  }
}

/** POST /api/v1/orders  {"product_id": "...", "quantity": 1} — buys from your wallet; returns the logins. */
export async function POST(req: NextRequest) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  const body = (await req.json().catch(() => null)) as { product_id?: string; productId?: string; quantity?: number } | null;
  const productId = body?.product_id ?? body?.productId;
  if (!productId) return apiError(400, 'invalid_request', 'product_id is required.');
  try {
    const r = await buyAsReseller(auth.user.id, String(productId), Number(body?.quantity ?? 1));
    const [orders, user] = await Promise.all([
      prisma.order.findMany({ where: { credentialId: { in: r.credentialIds } }, include: { credential: { select: { login: true, secretEnc: true } } } }),
      prisma.user.findUniqueOrThrow({ where: { id: auth.user.id }, select: { balance: true } }),
    ]);
    await logActivity({ actor: 'customer', actorName: auth.user.name, action: 'api.order', detail: `Reseller ${auth.user.name} bought ${r.credentialIds.length} × ${r.title} from ${r.storeName} via the API.` });
    return apiOk(
      {
        order: {
          ids: orders.map((o) => o.id),
          product: r.title,
          store: r.storeName,
          quantity: orders.length,
          unit_price: ngn(r.unit),
          total: ngn(r.total),
          currency: 'NGN',
          items: orders.map((o) => ({ order_id: o.id, ...item(o.credential) })),
        },
        balance: ngn(user.balance),
      },
      201,
    );
  } catch (e) {
    if (e instanceof BuyError) {
      const msg = e.message;
      const code = /balance/i.test(msg) ? 'insufficient_balance' : /stock|left/i.test(msg) ? 'out_of_stock' : /not available/i.test(msg) ? 'not_found' : 'invalid_request';
      return apiError(code === 'not_found' ? 404 : code === 'insufficient_balance' ? 402 : 400, code, msg);
    }
    return apiError(500, 'server_error', 'Could not complete the order. You were not charged.');
  }
}

/** GET /api/v1/orders?page=1 — your purchases, newest first (100 per page), with logins. */
export async function GET(req: NextRequest) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page')) || 1);
  const where = { source: 'api', customer: { resellerId: auth.user.id } };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 100,
      take: 100,
      include: { listing: { select: { id: true, title: true } }, store: { select: { name: true } }, credential: { select: { login: true, secretEnc: true } } },
    }),
    prisma.order.count({ where }),
  ]);
  return apiOk({
    page,
    total,
    orders: orders.map((o) => ({ id: o.id, created_at: o.createdAt, product: { id: o.listing.id, title: o.listing.title }, store: o.store.name, price: ngn(o.amount), ...item(o.credential) })),
  });
}
