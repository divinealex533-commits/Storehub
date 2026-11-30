import crypto from 'node:crypto';
import type { Payment, PaymentProvider, PaymentPurpose, Plan } from '@prisma/client';
import { prisma } from './db';
import { logActivity } from './activity';
import { PLANS } from './plans';
import { completeCheckout, creditTopup } from './purchase';
import { settleReportFee } from './reports';
import { getSettings } from './settings';
import { extendStore } from './subscription';

/**
 * Online payments through Flutterwave and Paystack.
 * Keys: FLW_SECRET_KEY (+ FLW_SECRET_HASH for webhooks) and PAYSTACK_SECRET_KEY.
 * Money is in kobo inside the site; Flutterwave takes naira, Paystack takes kobo.
 */

export const PROVIDER_NAME: Record<PaymentProvider, string> = { FLUTTERWAVE: 'Flutterwave', PAYSTACK: 'Paystack' };

/** The checkouts that are switched on in Admin → Settings AND have their secret key set. */
export async function availableProviders(): Promise<PaymentProvider[]> {
  const s = await getSettings();
  const out: PaymentProvider[] = [];
  if (s.flutterwave && process.env.FLW_SECRET_KEY) out.push('FLUTTERWAVE');
  if (s.paystack && process.env.PAYSTACK_SECRET_KEY) out.push('PAYSTACK');
  return out;
}

function newReference() {
  return `SHP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Creates a payment and returns the gateway page to send the payer to.
 * origin: the site address the payer is on (so they come back to the same domain).
 */
export async function startPayment(opts: {
  provider: PaymentProvider;
  purpose: PaymentPurpose;
  amount: number;
  email: string;
  name: string;
  origin: string;
  returnTo: string;
  storeId?: string;
  customerId?: string;
  userId?: string;
  checkoutId?: string;
  plan?: Plan;
  description: string;
}): Promise<{ url: string } | { error: string }> {
  if (!(await availableProviders()).includes(opts.provider)) return { error: `${PROVIDER_NAME[opts.provider]} is not available right now.` };
  if (opts.amount < 10000) return { error: 'The smallest online payment is ₦100.' };
  const reference = newReference();
  await prisma.payment.create({
    data: {
      reference,
      provider: opts.provider,
      purpose: opts.purpose,
      amount: opts.amount,
      email: opts.email,
      returnTo: opts.returnTo,
      storeId: opts.storeId ?? null,
      customerId: opts.customerId ?? null,
      userId: opts.userId ?? null,
      checkoutId: opts.checkoutId ?? null,
      plan: opts.plan ?? null,
    },
  });
  const callback = `${opts.origin}/api/pay/callback?ref=${reference}`;
  const site = (await getSettings()).name;

  try {
    if (opts.provider === 'PAYSTACK') {
      const res = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: opts.email, amount: opts.amount, reference, callback_url: callback, metadata: { purpose: opts.purpose, description: opts.description } }),
      });
      const body = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: { authorization_url?: string } };
      if (!body.status || !body.data?.authorization_url) return { error: body.message ?? 'Paystack could not start the payment.' };
      return { url: body.data.authorization_url };
    }
    const res = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tx_ref: reference,
        amount: opts.amount / 100,
        currency: 'NGN',
        redirect_url: callback,
        customer: { email: opts.email, name: opts.name },
        customizations: { title: site, description: opts.description },
        meta: { purpose: opts.purpose },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string; data?: { link?: string } };
    if (body.status !== 'success' || !body.data?.link) return { error: body.message ?? 'Flutterwave could not start the payment.' };
    return { url: body.data.link };
  } catch {
    return { error: 'Could not reach the payment provider. Please try again.' };
  }
}

/** Asks the gateway whether the payment really succeeded, for the full amount, in naira. */
async function verifyWithGateway(p: Payment): Promise<{ ok: boolean; providerRef?: string }> {
  try {
    if (p.provider === 'PAYSTACK') {
      const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(p.reference)}`, {
        headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
        cache: 'no-store',
      });
      const body = (await res.json().catch(() => ({}))) as { data?: { status?: string; amount?: number; currency?: string; id?: number; reference?: string } };
      const d = body.data;
      return { ok: d?.status === 'success' && d.reference === p.reference && (d.amount ?? 0) >= p.amount && d.currency === 'NGN', providerRef: d?.id ? String(d.id) : undefined };
    }
    const res = await fetch(`https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(p.reference)}`, {
      headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` },
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => ({}))) as { data?: { status?: string; amount?: number; currency?: string; id?: number; tx_ref?: string } };
    const d = body.data;
    return {
      ok: d?.status === 'successful' && d.tx_ref === p.reference && Math.round((d.amount ?? 0) * 100) >= p.amount && d.currency === 'NGN',
      providerRef: d?.id ? String(d.id) : undefined,
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Checks a payment with the gateway and, the first time it succeeds, delivers what was paid for.
 * Safe to call many times (callback page, webhooks, retries): the work happens once.
 */
export async function confirmPayment(reference: string): Promise<{ status: 'success' | 'pending' | 'failed'; payment: Payment | null }> {
  const p = await prisma.payment.findUnique({ where: { reference } });
  if (!p) return { status: 'failed', payment: null };
  if (p.status === 'SUCCESS') return { status: 'success', payment: p };
  if (p.status === 'FAILED') return { status: 'failed', payment: p };

  const v = await verifyWithGateway(p);
  if (!v.ok) return { status: 'pending', payment: p };

  // Claim it: only one caller moves it from PENDING to SUCCESS and delivers.
  const claimed = await prisma.payment.updateMany({ where: { id: p.id, status: 'PENDING' }, data: { status: 'SUCCESS', paidAt: new Date(), providerRef: v.providerRef } });
  if (!claimed.count) return { status: 'success', payment: p };
  await deliver(p);
  return { status: 'success', payment: { ...p, status: 'SUCCESS' } };
}

async function deliver(p: Payment) {
  const via = PROVIDER_NAME[p.provider];
  if (p.purpose === 'CHECKOUT' && p.checkoutId) {
    const r = await completeCheckout(p.checkoutId);
    const c = await prisma.checkout.findUnique({ where: { id: p.checkoutId }, include: { listing: { select: { title: true } }, customer: { select: { name: true } }, store: { select: { name: true } } } });
    if (c) {
      await logActivity({
        storeId: c.storeId,
        actor: 'customer',
        actorName: c.customer.name,
        action: r === 'refunded' ? 'order.refunded' : 'order.paid',
        detail: r === 'refunded'
          ? `${c.customer.name} paid via ${via} but ${c.listing.title} sold out; refunded to their wallet.`
          : `${c.customer.name} paid ₦${(p.amount / 100).toLocaleString()} via ${via} for ${c.quantity} × ${c.listing.title} at ${c.store.name}.`,
      });
    }
  } else if (p.purpose === 'TOPUP' && p.customerId) {
    await creditTopup(p.customerId, p.amount);
    await logActivity({ storeId: p.storeId, actor: 'customer', action: 'wallet.topup', detail: `A customer topped up ₦${(p.amount / 100).toLocaleString()} via ${via}.` });
  } else if (p.purpose === 'SUBSCRIPTION' && p.storeId && p.plan) {
    const { start, end } = await extendStore(p.storeId, p.plan, PLANS[p.plan].days);
    await prisma.subscription.create({
      data: { storeId: p.storeId, plan: p.plan, amount: p.amount, days: PLANS[p.plan].days, method: 'online', senderName: via, status: 'APPROVED', reviewedAt: new Date(), periodStart: start, periodEnd: end },
    });
    await logActivity({ storeId: p.storeId, actor: 'seller', action: 'subscription.paid', detail: `Paid the ${PLANS[p.plan].name} plan via ${via} (active until ${end.toDateString()}).` });
  } else if (p.purpose === 'RESELLER_TOPUP' && p.userId) {
    const u = await prisma.user.update({ where: { id: p.userId }, data: { balance: { increment: p.amount } } });
    await prisma.resellerTx.create({ data: { userId: p.userId, type: 'topup', amount: p.amount, description: `Wallet top-up via ${via}` } });
    await logActivity({ actor: 'customer', actorName: u.name, action: 'reseller.topup', detail: `Reseller ${u.name} topped up ₦${(p.amount / 100).toLocaleString()} via ${via}.` });
  } else if (p.purpose === 'REPORT_FEE' && p.storeId) {
    await settleReportFee(p.storeId, `paid via ${via}`);
  }
}

/** Paystack webhook signature: HMAC-SHA512 of the raw body with the secret key. */
export function paystackSignatureOk(raw: string, signature: string | null) {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key || !signature) return false;
  const expected = crypto.createHmac('sha512', key).update(raw).digest('hex');
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

/** Flutterwave webhook: the "verif-hash" header must equal FLW_SECRET_HASH (set in your Flutterwave dashboard). */
export function flutterwaveHashOk(hash: string | null) {
  const secret = process.env.FLW_SECRET_HASH;
  if (!secret || !hash) return false;
  return secret.length === hash.length && crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(hash));
}

/** The address the visitor is on, e.g. https://mystore.com, for gateway return links. */
export function originFrom(h: { get(name: string): string | null }) {
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
