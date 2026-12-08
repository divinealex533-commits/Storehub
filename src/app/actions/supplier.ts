'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { logActivity } from '@/lib/activity';
import { getSettings } from '@/lib/settings';
import { isBlockedProduct, recoverMissedOrders, repriceSupplier, syncSupplier } from '@/lib/supplier';
import type { FormState } from './types';

export async function syncSupplierNow(_: FormState, _fd: FormData): Promise<FormState> {
  await requireAdmin();
  const r = await syncSupplier({ force: true });
  revalidatePath('/', 'layout');
  if (!r.ok) return { error: `Sync failed: ${r.error}` };
  return { ok: `Synced ${r.count} YoungPG products.` };
}

/** Saves the markup (₦ added to every YoungPG price) and reprices all their products straight away. */
export async function saveSupplierMarkup(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const markup = Math.round(Number(fd.get('markup')));
  if (!Number.isFinite(markup) || markup < 0 || markup > 1_000_000) return { error: 'Enter an amount in naira, e.g. 2500.' };
  const current = await getSettings();
  const next = { ...current, supplierMarkup: markup };
  await prisma.setting.upsert({ where: { key: 'site' }, create: { key: 'site', value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  revalidateTag('settings');
  const n = await repriceSupplier(markup);
  await logActivity({ actor: 'admin', action: 'supplier.markup', detail: `Set the YoungPG markup to ₦${markup.toLocaleString()} and repriced ${n} products.` });
  revalidatePath('/', 'layout');
  return { ok: `Markup set to ₦${markup.toLocaleString()}. ${n} product prices updated.` };
}

/** The YoungPG balance below which the admin gets warned. */
export async function saveSupplierAlert(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const limit = Math.round(Number(fd.get('limit')));
  if (!Number.isFinite(limit) || limit < 0 || limit > 100_000_000) return { error: 'Enter an amount in naira, e.g. 20000.' };
  const current = await getSettings();
  const next = { ...current, supplierLowBalance: limit };
  await prisma.setting.upsert({ where: { key: 'site' }, create: { key: 'site', value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  revalidateTag('settings');
  revalidatePath('/admin', 'layout');
  return { ok: `You'll be warned when YoungPG drops below ₦${limit.toLocaleString()}.` };
}

export async function recoverSupplierOrders(_: FormState, _fd: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    const n = await recoverMissedOrders();
    revalidatePath('/', 'layout');
    return { ok: n ? `Recovered ${n} accounts into stock.` : 'Nothing missing: every YoungPG order is already on the site.' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Could not reach YoungPG.' };
  }
}

export async function toggleSupplierProduct(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id') ?? '');
  const l = await prisma.listing.findFirst({ where: { id, supplier: { not: null } }, select: { hiddenByAdmin: true, title: true } });
  if (!l || (l.hiddenByAdmin && isBlockedProduct(l.title))) return;
  await prisma.listing.update({ where: { id }, data: { hiddenByAdmin: !l.hiddenByAdmin } });
  revalidatePath('/', 'layout');
}
