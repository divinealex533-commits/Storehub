'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { logActivity } from '@/lib/activity';
import { naira } from '@/lib/format';
import { PROVIDER_NAME, recoverPayment } from '@/lib/payments';
import { rateLimit } from '@/lib/ratelimit';
import type { FormState } from './types';

const WHAT: Record<string, string> = {
  CHECKOUT: 'order delivered',
  TOPUP: 'wallet credited',
  RESELLER_TOPUP: 'API wallet credited',
  SUBSCRIPTION: 'plan activated',
  REPORT_FEE: 'report fee cleared',
};

/** Admin → Payment recovery: check one payment with the gateway and credit it if the money arrived. */
export async function recoverOnePayment(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (!rateLimit(`recover:${admin.id}`, 60, 60 * 1000)) return { error: 'Too many checks. Wait a minute.' };
  const input = String(fd.get('ref') ?? '').trim().slice(0, 100);
  if (!input) return { error: 'Enter the customer’s email, the payment reference or the transaction ID.' };
  if (input.includes('@')) return recoverByEmail(input.toLowerCase());
  const r = await recoverPayment(input);
  revalidatePath('/admin/payments');
  if (r.result === 'not_found') return { error: `No payment on this site matches “${input}”. Check the reference on the customer’s receipt (it starts with SHP-).` };
  const p = r.payment;
  const who = `${p.email} · ${naira(p.amount)} via ${PROVIDER_NAME[p.provider]}`;
  if (r.result === 'already') return { ok: `Already credited: ${who}. Nothing more to do.` };
  if (r.result === 'not_paid') {
    return { error: `${PROVIDER_NAME[p.provider]} says this payment is “${r.gatewayStatus}”${r.paidAmount !== undefined && r.paidAmount < p.amount ? ` (only ${naira(r.paidAmount)} paid)` : ''}, so nothing was credited: ${who}.` };
  }
  await logActivity({ storeId: p.storeId, actor: 'admin', action: 'payment.recovered', detail: `Admin recovered ${p.reference}: ${who}, ${WHAT[p.purpose] ?? 'credited'}.` });
  return { ok: `Recovered! ${who}: ${WHAT[p.purpose] ?? 'credited'}.` };
}

/** Every unfinished payment made with this email (last 30 days): check each and credit the paid ones. */
async function recoverByEmail(email: string): Promise<FormState> {
  const list = await prisma.payment.findMany({
    where: { email: { equals: email, mode: 'insensitive' }, createdAt: { gt: new Date(Date.now() - 30 * 86_400_000) } },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  if (!list.length) return { error: `No payments from ${email} in the last 30 days. Check the spelling, or ask for the reference on their receipt.` };
  const open = list.filter((p) => p.status !== 'SUCCESS');
  if (!open.length) return { ok: `All ${list.length} payment${list.length === 1 ? '' : 's'} from ${email} are already credited. Nothing to recover.` };
  const done: string[] = [];
  const notPaid: string[] = [];
  for (const p of open) {
    const r = await recoverPayment(p.reference);
    if (r.result === 'recovered') {
      done.push(`${naira(p.amount)} (${WHAT[p.purpose] ?? 'credited'})`);
      await logActivity({ storeId: p.storeId, actor: 'admin', action: 'payment.recovered', detail: `Admin recovered ${p.reference}: ${p.email} · ${naira(p.amount)} via ${PROVIDER_NAME[p.provider]}.` });
    } else if (r.result === 'not_paid') {
      notPaid.push(`${naira(p.amount)}: ${r.gatewayStatus}`);
    }
  }
  revalidatePath('/admin/payments');
  if (done.length) return { ok: `Recovered ${done.length} for ${email}: ${done.join(', ')}.${notPaid.length ? ` Not paid: ${notPaid.join(', ')}.` : ''}` };
  return { error: `Checked ${open.length} unfinished payment${open.length === 1 ? '' : 's'} from ${email}. None were actually paid (${notPaid.join(', ') || 'no answer from the gateway'}).` };
}

/** Checks every unfinished payment from the last 7 days in one go. */
export async function recoverAllPending(_: FormState, _fd: FormData): Promise<FormState> {
  await requireAdmin();
  const pending = await prisma.payment.findMany({
    where: { status: { in: ['PENDING', 'FAILED'] }, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) } },
    orderBy: { createdAt: 'desc' },
    take: 25,
    select: { reference: true },
  });
  let recovered = 0;
  let total = 0;
  for (const p of pending) {
    const r = await recoverPayment(p.reference);
    if (r.result === 'recovered') {
      recovered++;
      total += r.payment.amount;
      await logActivity({ storeId: r.payment.storeId, actor: 'admin', action: 'payment.recovered', detail: `Admin recovered ${r.payment.reference}: ${r.payment.email} · ${naira(r.payment.amount)}.` });
    }
  }
  revalidatePath('/admin/payments');
  if (!pending.length) return { ok: 'No unfinished payments in the last 7 days.' };
  return { ok: recovered ? `Checked ${pending.length} payments: recovered ${recovered} (${naira(total)}).` : `Checked ${pending.length} payments: none were actually paid.` };
}
