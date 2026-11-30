import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { apiAuth, toNaira } from '@/lib/api';
import { decryptSecret } from '@/lib/crypto';
import { BuyError, buyWithWallet } from '@/lib/purchase';

export const dynamic = 'force-dynamic';

async function deliver(credentialIds: string[]) {
  const creds = await prisma.credential.findMany({ where: { id: { in: credentialIds } } });
  return creds.map((c) => {
    const s = decryptSecret(c.secretEnc);
    return { login: c.login, password: s.password, details: s.notes ?? '' };
  });
}

/** Buy from the wallet: { "productId": "...", "quantity": 1, "coupon": "OPTIONAL" } */
export async function POST(req: NextRequest) {
  const auth = await apiAuth(req);
  if ('error' in auth) return auth.error;
  const body = (await req.json().catch(() => null)) as { productId?: string; quantity?: number; coupon?: string } | null;
  if (!body?.productId) return NextResponse.json({ error: 'productId is required.' }, { status: 400 });
  try {
    const r = await buyWithWallet({
      store: auth.store,
      customerId: auth.customer.id,
      listingId: body.productId,
      quantity: Number(body.quantity ?? 1),
      coupon: body.coupon,
      source: 'api',
    });
    return NextResponse.json({ ok: true, total: toNaira(r.total), items: await deliver(r.credentialIds) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof BuyError ? e.message : 'Could not complete the order.' }, { status: 400 });
  }
}

/** Your last 50 orders, with logins */
export async function GET(req: NextRequest) {
  const auth = await apiAuth(req);
  if ('error' in auth) return auth.error;
  const orders = await prisma.order.findMany({
    where: { customerId: auth.customer.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { listing: { select: { title: true } }, credential: true },
  });
  return NextResponse.json({
    orders: orders.map((o) => {
      const s = decryptSecret(o.credential.secretEnc);
      return { id: o.id, product: o.listing.title, price: toNaira(o.amount), at: o.createdAt, login: o.credential.login, password: s.password, details: s.notes ?? '' };
    }),
  });
}
