import { cookies } from 'next/headers';
import { prisma } from './db';
import { livePrice } from './deal';
import { stockOf } from './stock';

/**
 * 🛒 Cart: kept in a cookie per store ("listingId:qty,listingId:qty"), so it works without logging in
 * and the server can read it. Paid from the wallet in one go.
 */
export const MAX_ITEMS = 15;
export const MAX_QTY = 50;

const cookieName = (storeId: string) => `sh_cart_${storeId}`;

export type CartLine = { listingId: string; qty: number };

export async function readCart(storeId: string): Promise<CartLine[]> {
  const raw = (await cookies()).get(cookieName(storeId))?.value ?? '';
  const out: CartLine[] = [];
  for (const part of raw.split(',')) {
    const [id, q] = part.split(':');
    const qty = Math.round(Number(q));
    if (id && /^[a-z0-9]{10,40}$/i.test(id) && qty >= 1 && !out.some((l) => l.listingId === id)) out.push({ listingId: id, qty: Math.min(qty, MAX_QTY) });
  }
  return out.slice(0, MAX_ITEMS);
}

export async function writeCart(storeId: string, lines: CartLine[]) {
  const jar = await cookies();
  const value = lines.slice(0, MAX_ITEMS).map((l) => `${l.listingId}:${l.qty}`).join(',');
  if (!value) jar.delete({ name: cookieName(storeId), path: '/' });
  else jar.set(cookieName(storeId), value, { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 86_400 });
}

export async function cartCount(storeId: string) {
  return (await readCart(storeId)).reduce((n, l) => n + l.qty, 0);
}

/** The cart with today's prices and stock. Items that were removed or hidden drop out. */
export async function cartItems(storeId: string) {
  const lines = await readCart(storeId);
  if (!lines.length) return { items: [], total: 0 };
  const listings = await prisma.listing.findMany({
    where: { id: { in: lines.map((l) => l.listingId) }, storeId, active: true, hiddenByAdmin: false },
    include: { _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } },
  });
  const items = lines.flatMap((l) => {
    const listing = listings.find((x) => x.id === l.listingId);
    if (!listing) return [];
    const stock = stockOf(listing);
    const unit = livePrice(listing);
    const qty = Math.min(l.qty, Math.max(stock, 0));
    return [{ listing, qty, wanted: l.qty, stock, unit, line: unit * qty }];
  });
  return { items, total: items.reduce((t, i) => t + i.line, 0) };
}
