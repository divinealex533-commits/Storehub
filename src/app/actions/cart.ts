'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { features } from '@/lib/plans';
import { cartItems, MAX_ITEMS, MAX_QTY, readCart, writeCart } from '@/lib/cart';
import { BuyError, buyWithWallet } from '@/lib/purchase';
import { originFrom, startPayment } from '@/lib/payments';
import { logActivity } from '@/lib/activity';
import { naira } from '@/lib/format';
import type { FormState } from './types';

async function storeOf(fd: FormData) {
  const store = await prisma.store.findUnique({ where: { id: String(fd.get('storeId') ?? '') } });
  if (!store) return null;
  const base = String(fd.get('base') ?? '') === '' ? '' : `/s/${store.slug}`;
  return { store, base };
}

/** 🛒 Add a product to the cart (or add more of it). */
export async function addToCart(fd: FormData) {
  const s = await storeOf(fd);
  if (!s) redirect('/');
  const listingId = String(fd.get('listingId') ?? '');
  const qty = Math.max(1, Math.min(MAX_QTY, Math.round(Number(fd.get('quantity')) || 1)));
  const ok = await prisma.listing.findFirst({ where: { id: listingId, storeId: s.store.id, active: true, hiddenByAdmin: false }, select: { id: true } });
  if (ok) {
    const lines = await readCart(s.store.id);
    const have = lines.find((l) => l.listingId === listingId);
    if (have) have.qty = Math.min(MAX_QTY, have.qty + qty);
    else if (lines.length < MAX_ITEMS) lines.push({ listingId, qty });
    await writeCart(s.store.id, lines);
  }
  redirect(`${s.base}/cart?added=1`);
}

/** Change how many of an item, or remove it (quantity 0). */
export async function updateCart(fd: FormData) {
  const s = await storeOf(fd);
  if (!s) redirect('/');
  const listingId = String(fd.get('listingId') ?? '');
  const qty = Math.max(0, Math.min(MAX_QTY, Math.round(Number(fd.get('quantity')) || 0)));
  const lines = (await readCart(s.store.id)).flatMap((l) => (l.listingId !== listingId ? [l] : qty ? [{ ...l, qty }] : []));
  await writeCart(s.store.id, lines);
  redirect(`${s.base}/cart`);
}

/**
 * Pay for the whole cart. From the wallet when there's enough; otherwise top up exactly what's missing
 * online, come back to the cart and pay from the wallet.
 */
export async function payCart(_: FormState, fd: FormData): Promise<FormState> {
  const s = await storeOf(fd);
  if (!s) return { error: 'Store not found.' };
  const f = features(s.store);
  if (!f.live) return { error: 'This store is closed at the moment.' };
  const customer = await getCustomer(s.store.id);
  if (!customer) redirect(`${s.base}/login?next=${encodeURIComponent(`${s.base}/cart`)}`);
  const { items, total } = await cartItems(s.store.id);
  const buyable = items.filter((i) => i.qty > 0);
  if (!buyable.length) return { error: 'Your cart is empty or everything in it has sold out.' };

  if (fd.get('method') !== 'WALLET') {
    if (!f.wallet) return { error: 'This store does not use wallets. Buy each product from its page.' };
    const shortfall = Math.max(10000, Math.ceil((total - customer.balance) / 10000) * 10000);
    if (customer.balance >= total) return { error: 'You already have enough in your wallet. Tap “Pay from wallet”.' };
    const pay = await startPayment({
      provider: fd.get('method') === 'PAYSTACK' ? 'PAYSTACK' : 'FLUTTERWAVE',
      purpose: 'TOPUP',
      amount: shortfall,
      email: customer.email,
      name: customer.name,
      origin: originFrom(await headers()),
      returnTo: `${s.base}/cart?topped=1`,
      storeId: s.store.id,
      customerId: customer.id,
      description: `Wallet top-up for cart at ${s.store.name}`,
    });
    if ('error' in pay) return { error: pay.error };
    redirect(pay.url);
  }

  if (customer.balance < total) return { error: `Your wallet has ${naira(customer.balance)} but the cart is ${naira(total)}. Top up the difference first.` };

  const bought: string[] = [];
  const failed: string[] = [];
  for (const i of buyable) {
    try {
      await buyWithWallet({ store: s.store, customerId: customer.id, listingId: i.listing.id, quantity: i.qty });
      bought.push(i.listing.id);
    } catch (e) {
      failed.push(`${i.listing.title}: ${e instanceof BuyError ? e.message : 'could not be bought'}`);
    }
  }
  // Bought items leave the cart; anything that failed stays so they can try again
  await writeCart(s.store.id, (await readCart(s.store.id)).filter((l) => !bought.includes(l.listingId)));
  if (bought.length) {
    await logActivity({ storeId: s.store.id, actor: 'customer', actorName: customer.name, action: 'order.paid', detail: `${customer.name} bought ${bought.length} products from the cart at ${s.store.name} (wallet).` });
  }
  revalidatePath(`/s/${s.store.slug}`, 'layout');
  if (!failed.length) redirect(`${s.base}/account?tab=orders&bought=1`);
  return bought.length
    ? { error: `Bought ${bought.length} item${bought.length === 1 ? '' : 's'} (see My orders). These didn't go through and are still in your cart: ${failed.join('; ')}` }
    : { error: failed.join('; ') };
}
