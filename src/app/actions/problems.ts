'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireAdmin, requireReseller, requireSeller } from '@/lib/auth';
import { getCustomer } from '@/lib/customerAuth';
import { logActivity } from '@/lib/activity';
import { naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { BuyError } from '@/lib/purchase';
import { closeProblem, declineProblem, escalateProblem, openProblem, PROBLEM_REASONS, refundProblem, replaceProblem } from '@/lib/problems';
import { rateLimit } from '@/lib/ratelimit';
import type { FormState } from './types';

const refresh = () => revalidatePath('/', 'layout');
const id = (fd: FormData) => String(fd.get('problemId') ?? '');
const errorOf = (e: unknown) => (e instanceof BuyError ? e.message : 'Something went wrong. Please try again.');

function reasonOf(fd: FormData) {
  const r = String(fd.get('reason') ?? '');
  return (PROBLEM_REASONS as readonly string[]).includes(r) ? r : 'Other';
}

/** The store a customer form belongs to. */
async function storeOf(fd: FormData) {
  return prisma.store.findUnique({ where: { id: String(fd.get('storeId') ?? '') } });
}

async function describe(problemId: string) {
  return prisma.orderProblem.findUnique({
    where: { id: problemId },
    include: { order: { include: { listing: { select: { title: true } } } }, customer: { select: { name: true } }, store: { select: { name: true } } },
  });
}

/* ───────── Buyers (store customers) ───────── */

export async function reportOrderProblem(_: FormState, fd: FormData): Promise<FormState> {
  const store = await storeOf(fd);
  if (!store || !features(store).live) return { error: 'This store is closed at the moment.' };
  const customer = await getCustomer(store.id);
  if (!customer) return { error: 'Log in again to report this order.' };
  if (!rateLimit(`problem:${customer.id}`, 10, 60 * 60 * 1000)) return { error: 'Too many reports. Try again later.' };
  const r = await openProblem({ customerId: customer.id, storeId: store.id, orderId: String(fd.get('orderId') ?? ''), reason: reasonOf(fd), details: String(fd.get('details') ?? '').trim() });
  if ('error' in r) return { error: r.error };
  const p = await describe(r.problem.id);
  await logActivity({ storeId: store.id, actor: 'customer', actorName: customer.name, action: 'problem.opened', detail: `${customer.name} reported a bad log: ${p?.order.listing.title} (${r.problem.reason}).` });
  refresh();
  return { ok: `Sent to the seller. They have ${r.sellerReplyHours} hours to replace it or refund you.` };
}

export async function escalateOrderProblem(_: FormState, fd: FormData): Promise<FormState> {
  const store = await storeOf(fd);
  if (!store) return { error: 'Store not found.' };
  const customer = await getCustomer(store.id);
  if (!customer) return { error: 'Log in again first.' };
  if (!(await escalateProblem(id(fd), customer.id))) return { error: 'You can ask the admin once the seller declines or their time runs out.' };
  const p = await describe(id(fd));
  await logActivity({ storeId: store.id, actor: 'customer', actorName: customer.name, action: 'problem.escalated', detail: `${customer.name} asked the admin to decide a bad log report on ${p?.order.listing.title} at ${store.name}.` });
  refresh();
  return { ok: 'Sent to the site admin. They will decide and you will see the result here.' };
}

export async function solveOrderProblem(_: FormState, fd: FormData): Promise<FormState> {
  const store = await storeOf(fd);
  if (!store) return { error: 'Store not found.' };
  const customer = await getCustomer(store.id);
  if (!customer) return { error: 'Log in again first.' };
  if (!(await closeProblem(id(fd), 'buyer', { customerId: customer.id }))) return { error: 'This report is already closed.' };
  refresh();
  return { ok: 'Marked as solved. Thanks!' };
}

/* ───────── Resellers (marketplace API) ───────── */

async function resellerCustomerFor(orderOrProblem: { orderId?: string; problemId?: string }, userId: string) {
  if (orderOrProblem.orderId) {
    const o = await prisma.order.findFirst({ where: { id: orderOrProblem.orderId, customer: { resellerId: userId } }, select: { storeId: true, customerId: true } });
    return o;
  }
  const p = await prisma.orderProblem.findFirst({ where: { id: orderOrProblem.problemId, customer: { resellerId: userId } }, select: { storeId: true, customerId: true } });
  return p;
}

export async function resellerReportProblem(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireReseller();
  if (!rateLimit(`problem:r:${user.id}`, 20, 60 * 60 * 1000)) return { error: 'Too many reports. Try again later.' };
  const orderId = String(fd.get('orderId') ?? '');
  const o = await resellerCustomerFor({ orderId }, user.id);
  if (!o) return { error: 'Order not found.' };
  const r = await openProblem({ customerId: o.customerId, storeId: o.storeId, orderId, reason: reasonOf(fd), details: String(fd.get('details') ?? '').trim() });
  if ('error' in r) return { error: r.error };
  const p = await describe(r.problem.id);
  await logActivity({ storeId: o.storeId, actor: 'customer', actorName: user.name, action: 'problem.opened', detail: `Reseller ${user.name} reported a bad log: ${p?.order.listing.title} (${r.problem.reason}).` });
  refresh();
  return { ok: `Sent to the seller. They have ${r.sellerReplyHours} hours to replace it or refund you.` };
}

export async function resellerEscalateProblem(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireReseller();
  const o = await resellerCustomerFor({ problemId: id(fd) }, user.id);
  if (!o || !(await escalateProblem(id(fd), o.customerId))) return { error: 'You can ask the admin once the seller declines or their time runs out.' };
  await logActivity({ storeId: o.storeId, actor: 'customer', actorName: user.name, action: 'problem.escalated', detail: `Reseller ${user.name} asked the admin to decide a bad log report.` });
  refresh();
  return { ok: 'Sent to the site admin.' };
}

export async function resellerSolveProblem(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireReseller();
  const o = await resellerCustomerFor({ problemId: id(fd) }, user.id);
  if (!o || !(await closeProblem(id(fd), 'buyer', { customerId: o.customerId }))) return { error: 'This report is already closed.' };
  refresh();
  return { ok: 'Marked as solved.' };
}

/* ───────── Sellers ───────── */

export async function sellerReplaceProblem(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  try {
    await replaceProblem(id(fd), 'seller', store.id);
  } catch (e) {
    return { error: errorOf(e) };
  }
  const p = await describe(id(fd));
  await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'problem.replaced', detail: `${store.name} replaced a bad log for ${p?.customer.name} (${p?.order.listing.title}).` });
  refresh();
  return { ok: 'Replaced. The buyer can see the new log in their orders.' };
}

export async function sellerRefundProblem(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  let amount = 0;
  try {
    amount = (await refundProblem(id(fd), 'seller', store.id)).amount;
  } catch (e) {
    return { error: errorOf(e) };
  }
  const p = await describe(id(fd));
  await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'problem.refunded', detail: `${store.name} refunded ${naira(amount)} to ${p?.customer.name} for a bad log (${p?.order.listing.title}).` });
  refresh();
  return { ok: `Refunded ${naira(amount)} to the buyer’s wallet.` };
}

export async function sellerDeclineProblem(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const note = String(fd.get('note') ?? '').trim();
  if (note.length < 5) return { error: 'Tell the buyer why the log is fine (for example, how to log in).' };
  if (!(await declineProblem(id(fd), store.id, note))) return { error: 'This report can no longer be declined.' };
  const p = await describe(id(fd));
  await logActivity({ storeId: store.id, actor: 'seller', actorName: store.name, action: 'problem.declined', detail: `${store.name} declined a bad log report from ${p?.customer.name}: “${note.slice(0, 120)}”.` });
  refresh();
  return { ok: 'Sent to the buyer. If they disagree, the admin will decide.' };
}

/* ───────── Admin ───────── */

export async function adminReplaceProblem(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    await replaceProblem(id(fd), 'admin');
  } catch (e) {
    return { error: errorOf(e) };
  }
  const p = await describe(id(fd));
  await logActivity({ storeId: p?.storeId, actor: 'admin', action: 'problem.replaced', detail: `Admin gave ${p?.customer.name} a replacement log from ${p?.store.name} (${p?.order.listing.title}).` });
  refresh();
  return { ok: 'Replaced with a new log from the seller’s stock.' };
}

export async function adminRefundProblem(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  let amount = 0;
  try {
    amount = (await refundProblem(id(fd), 'admin')).amount;
  } catch (e) {
    return { error: errorOf(e) };
  }
  const p = await describe(id(fd));
  await logActivity({ storeId: p?.storeId, actor: 'admin', action: 'problem.refunded', detail: `Admin refunded ${naira(amount)} to ${p?.customer.name}, taken from ${p?.store.name} (${p?.order.listing.title}).` });
  refresh();
  return { ok: `Refunded ${naira(amount)}. Taken from the seller’s balance.` };
}

export async function adminCloseProblem(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const note = String(fd.get('note') ?? '').trim();
  if (!(await closeProblem(id(fd), 'admin', { note }))) return { error: 'This report is already closed.' };
  const p = await describe(id(fd));
  await logActivity({ storeId: p?.storeId, actor: 'admin', action: 'problem.closed', detail: `Admin closed a bad log report from ${p?.customer.name} in favour of ${p?.store.name}.` });
  refresh();
  return { ok: 'Closed in the seller’s favour.' };
}
