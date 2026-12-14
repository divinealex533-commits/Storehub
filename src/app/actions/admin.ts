'use server';

import { alertSaved } from '@/lib/wishlist';
import { livePrice } from '@/lib/deal';
import { revalidatePath, revalidateTag } from 'next/cache';
import type { Plan } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { PLANS } from '@/lib/plans';
import { DEFAULT_SETTINGS, getSettings, type SiteSettings } from '@/lib/settings';
import { cleanDomain } from '@/lib/store';
import { addDomainToVercel, vercelConfigured } from '@/lib/vercel';
import { logActivity } from '@/lib/activity';
import { notifyUser } from '@/lib/push';
import { readImage } from '@/lib/image';
import { settleReportFee } from '@/lib/reports';
import { extendStore } from '@/lib/subscription';
import type { FormState } from './types';

const done = () => revalidatePath('/', 'layout');
const DAY = 86_400_000;

// ── Subscriptions ────────────────────────────────────

/** Approving opens the store for the plan's days, added on top of any time still left. */
export async function reviewSubscription(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(fd.get('id'));
  const sub = await prisma.subscription.findUnique({ where: { id }, include: { store: true } });
  if (!sub) return { error: 'Payment not found.' };
  if (sub.status !== 'PENDING') return { error: 'This payment was already handled.' };

  if (fd.get('decision') === 'reject') {
    await prisma.subscription.update({ where: { id }, data: { status: 'REJECTED', reviewNote: String(fd.get('note') ?? '').slice(0, 300), reviewedAt: new Date() } });
    await logActivity({ storeId: sub.storeId, actor: 'admin', action: 'subscription.rejected', detail: `Rejected ${sub.store.name}'s ${PLANS[sub.plan].name} payment.` });
    done();
    return { ok: 'Payment rejected. The seller will see your note.' };
  }

  const { start, end } = await extendStore(sub.storeId, sub.plan, sub.days);
  await prisma.subscription.update({ where: { id }, data: { status: 'APPROVED', reviewedAt: new Date(), periodStart: start, periodEnd: end } });
  await logActivity({ storeId: sub.storeId, actor: 'admin', action: 'subscription.approved', detail: `Approved ${sub.store.name}'s ${PLANS[sub.plan].name} plan (until ${end.toDateString()}).` });
  done();
  return { ok: `Approved. ${sub.store.name} is on ${PLANS[sub.plan].name} until ${end.toDateString()}.` };
}

/** Admin pays a seller's withdrawal (mark paid) or rejects it (money goes back to their balance). */
export async function reviewWithdrawal(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(fd.get('id'));
  const w = await prisma.withdrawal.findUnique({ where: { id }, include: { store: { select: { name: true } } } });
  if (!w) return { error: 'Withdrawal not found.' };
  if (w.status !== 'PENDING') return { error: 'This withdrawal was already handled.' };
  const note = String(fd.get('note') ?? '').trim().slice(0, 300);
  if (fd.get('decision') === 'reject') {
    await prisma.$transaction([
      prisma.withdrawal.update({ where: { id }, data: { status: 'REJECTED', note, reviewedAt: new Date() } }),
      prisma.store.update({ where: { id: w.storeId }, data: { balance: { increment: w.amount } } }),
    ]);
    await logActivity({ storeId: w.storeId, actor: 'admin', action: 'withdrawal.rejected', detail: `Rejected ${w.store.name}'s withdrawal of ₦${(w.amount / 100).toLocaleString()} (returned to balance).` });
    done();
    return { ok: 'Rejected. The money went back to the seller’s balance.' };
  }
  await prisma.withdrawal.update({ where: { id }, data: { status: 'PAID', note, reviewedAt: new Date() } });
  await logActivity({ storeId: w.storeId, actor: 'admin', action: 'withdrawal.paid', detail: `Paid ${w.store.name} ₦${(w.amount / 100).toLocaleString()}.` });
  done();
  return { ok: `Marked as paid: ₦${(w.amount / 100).toLocaleString()} to ${w.store.name}.` };
}

/** Approve or reject a reseller's API key request. */
/** A seller or reseller forgot their password and texted the admin. */
export async function setUserPassword(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const password = String(fd.get('password') ?? '');
  if (password.length < 8 || password.length > 100) return { error: 'Password must be at least 8 characters.' };
  if (password !== String(fd.get('confirmPassword') ?? '')) return { error: 'The two passwords don’t match.' };
  const res = await prisma.user.updateMany({
    where: { id: String(fd.get('id')), role: { not: 'ADMIN' } },
    data: { passwordHash: await bcrypt.hash(password, 12), sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null },
  });
  if (!res.count) return { error: 'Account not found.' };
  return { ok: 'Password changed. Send the new password to them privately.' };
}

export async function reviewApiKey(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id'));
  const approve = fd.get('decision') === 'approve';
  const k = await prisma.apiKey.update({
    where: { id },
    data: approve ? { approved: true, rejectedAt: null } : { approved: false, rejectedAt: new Date() },
    include: { user: { select: { name: true } } },
  });
  await logActivity({ actor: 'admin', action: approve ? 'apikey.approved' : 'apikey.rejected', detail: `${approve ? 'Approved' : 'Rejected'} ${k.user.name}'s API key “${k.name}”.` });
  done();
}

/** Add or remove money in a reseller's API wallet (e.g. a refund or a bank transfer you received). */
export async function adjustResellerBalance(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(fd.get('id'));
  const amount = Math.round(Number(fd.get('amount')) * 100);
  if (!Number.isFinite(amount) || amount === 0) return { error: 'Enter an amount (minus to remove).' };
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 120) || (amount > 0 ? 'Added by the admin' : 'Removed by the admin');
  const r = await prisma.user.updateMany({ where: { id, role: 'RESELLER', ...(amount < 0 ? { balance: { gte: -amount } } : {}) }, data: { balance: { increment: amount } } });
  if (!r.count) return { error: 'Not enough balance to remove that much.' };
  await prisma.resellerTx.create({ data: { userId: id, type: 'adjustment', amount, description: reason } });
  await logActivity({ actor: 'admin', action: 'reseller.adjusted', detail: `${amount > 0 ? 'Added' : 'Removed'} ₦${Math.abs(amount / 100).toLocaleString()} ${amount > 0 ? 'to' : 'from'} a reseller wallet: ${reason}.` });
  done();
  return { ok: 'Wallet updated.' };
}

/** Dismiss a report that isn't fair (it stops counting towards the fee). */
export async function dismissReport(fd: FormData) {
  await requireAdmin();
  await prisma.report.update({ where: { id: String(fd.get('id')) }, data: { dismissed: fd.get('dismissed') !== 'false' } });
  done();
}

/** Clear a store's report fee without payment, and reopen it. */
export async function waiveReportFee(fd: FormData) {
  await requireAdmin();
  await settleReportFee(String(fd.get('id')), 'waived by the admin');
  done();
}

/** Manually set a store's plan and add (or remove) days, e.g. for a cash payment or a gift. */
export async function adjustStore(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(fd.get('id'));
  const store = await prisma.store.findUnique({ where: { id } });
  if (!store) return { error: 'Store not found.' };
  const plan = String(fd.get('plan')) as Plan;
  if (!(plan in PLANS)) return { error: 'Choose a plan.' };
  const days = Math.round(Number(fd.get('days')) || 0);
  const now = new Date();
  const base = store.activeUntil && store.activeUntil > now ? store.activeUntil : now;
  const activeUntil = days ? new Date(base.getTime() + days * DAY) : store.activeUntil;
  await prisma.store.update({ where: { id }, data: { plan, activeUntil } });
  await logActivity({ storeId: id, actor: 'admin', action: 'store.adjusted', detail: `Set ${store.name} to ${PLANS[plan].name}${days ? `, ${days > 0 ? '+' : ''}${days} days` : ''}.` });
  done();
  return { ok: `Saved. ${store.name}: ${PLANS[plan].name}${activeUntil ? ` until ${activeUntil.toDateString()}` : ''}.` };
}

export async function setStoreFlag(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id'));
  const flag = String(fd.get('flag'));
  const value = fd.get('value') === 'true';
  if (flag === 'suspended' || flag === 'featured') {
    await prisma.store.update({ where: { id }, data: flag === 'suspended' ? { suspended: value } : { featured: value } });
  }
  await logActivity({ storeId: id, actor: 'admin', action: `store.${flag}`, detail: `${value ? 'Turned on' : 'Turned off'} “${flag}” for a store.` });
  if (flag === 'banned') {
    const store = await prisma.store.findUnique({ where: { id }, select: { ownerId: true } });
    if (store) await prisma.user.update({ where: { id: store.ownerId }, data: { banned: value, sessionVersion: { increment: 1 } } });
  }
  done();
}

// ── Domains ──────────────────────────────────────────

export async function updateDomainRequest(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(fd.get('id'));
  const req = await prisma.domainRequest.findUnique({ where: { id } });
  if (!req) return { error: 'Request not found.' };
  const status = String(fd.get('status'));
  const adminNote = String(fd.get('adminNote') ?? '').trim().slice(0, 300);

  if (status === 'CONNECTED') {
    const domain = cleanDomain(String(fd.get('domain') ?? req.domain));
    if (!domain) return { error: 'Enter a valid domain.' };
    const taken = await prisma.store.findFirst({ where: { customDomain: domain, NOT: { id: req.storeId } }, select: { name: true } });
    if (taken) return { error: `${domain} is already connected to ${taken.name}.` };
    let vercelNote = '';
    if (vercelConfigured()) {
      const r = await addDomainToVercel(domain);
      vercelNote = 'error' in r ? ` Vercel: ${r.error} Add it by hand in Vercel → Domains.` : ' Added to Vercel too.';
    } else {
      vercelNote = ' Remember to add it in Vercel → Project → Settings → Domains.';
    }
    await prisma.$transaction([
      prisma.domainRequest.update({ where: { id }, data: { status: 'CONNECTED', domain, adminNote } }),
      prisma.store.update({ where: { id: req.storeId }, data: { customDomain: domain, domainChoice: 'OWN' } }),
    ]);
    done();
    await logActivity({ storeId: req.storeId, actor: 'admin', action: 'domain.connected', detail: `Connected ${domain}.` });
    return { ok: `${domain} is now connected to the store.${vercelNote}` };
  }
  if (status === 'PURCHASED' || status === 'CANCELLED' || status === 'REQUESTED') {
    await prisma.domainRequest.update({ where: { id }, data: { status, adminNote } });
    done();
    return { ok: 'Request updated.' };
  }
  return { error: 'Choose a status.' };
}

export async function disconnectDomain(fd: FormData) {
  await requireAdmin();
  await prisma.store.update({ where: { id: String(fd.get('id')) }, data: { customDomain: null } });
  done();
}

// ── Products & chat ──────────────────────────────────

export async function setListingHidden(fd: FormData) {
  await requireAdmin();
  await prisma.listing.update({ where: { id: String(fd.get('id')) }, data: { hiddenByAdmin: fd.get('hidden') === 'true' } });
  done();
}

export async function deleteChatMessage(fd: FormData) {
  await requireAdmin();
  await prisma.chatMessage.update({ where: { id: String(fd.get('id')) }, data: { deletedAt: new Date() } });
  revalidatePath('/admin/chat');
}

// ── Bank accounts, categories, settings ──────────────

export async function addBankAccount(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const bankName = String(fd.get('bankName') ?? '').trim();
  const accountName = String(fd.get('accountName') ?? '').trim();
  const accountNumber = String(fd.get('accountNumber') ?? '').replace(/\s/g, '');
  if (!bankName || !accountName || !/^\d{6,20}$/.test(accountNumber)) return { error: 'Fill in the bank, account name and account number.' };
  await prisma.bankAccount.create({ data: { bankName, accountName, accountNumber } });
  done();
  return { ok: 'Bank account added. Sellers will see it when they subscribe.' };
}

export async function toggleBankAccount(fd: FormData) {
  await requireAdmin();
  await prisma.bankAccount.update({ where: { id: String(fd.get('id')) }, data: { active: fd.get('active') === 'true' } });
  done();
}

export async function addCategory(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(fd.get('name') ?? '').trim().slice(0, 40);
  if (name.length < 2) return { error: 'Enter a category name.' };
  const icon = await readImage(fd.get('icon'), 3 * 1024 * 1024);
  if ('error' in icon) return { error: icon.error };
  try {
    await prisma.category.create({
      data: {
        name,
        emoji: String(fd.get('emoji') ?? '').trim().slice(0, 4),
        order: Number(fd.get('order')) || 0,
        ...(icon.image ? { iconAt: new Date(), icon: { create: icon.image } } : {}),
      },
    });
  } catch {
    return { error: 'That category already exists.' };
  }
  revalidateTag('categories');
  done();
  return { ok: `Category “${name}” added.` };
}

/** Upload (or replace) a category's icon image. */
export async function setCategoryIcon(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(fd.get('id') ?? '');
  const icon = await readImage(fd.get('icon'), 3 * 1024 * 1024);
  if ('error' in icon) return { error: icon.error };
  if (!icon.image) return { error: 'Choose an image first.' };
  const cat = await prisma.category.findUnique({ where: { id }, select: { id: true } });
  if (!cat) return { error: 'Category not found.' };
  await prisma.$transaction([
    prisma.categoryIcon.upsert({ where: { categoryId: id }, create: { categoryId: id, ...icon.image }, update: icon.image }),
    prisma.category.update({ where: { id }, data: { iconAt: new Date() } }),
  ]);
  revalidateTag('categories');
  done();
  return { ok: 'Picture saved. It now shows on this category and its products.' };
}

export async function removeCategoryIcon(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get('id') ?? '');
  await prisma.$transaction([prisma.categoryIcon.deleteMany({ where: { categoryId: id } }), prisma.category.updateMany({ where: { id }, data: { iconAt: null } })]);
  revalidateTag('categories');
  done();
}

export async function deleteCategory(fd: FormData) {
  await requireAdmin();
  await prisma.category.delete({ where: { id: String(fd.get('id')) } });
  revalidateTag('categories');
  done();
}

export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const current = await getSettings();
  const num = (k: string, fallback: number) => {
    const n = Number(fd.get(k));
    return fd.get(k) !== null && Number.isFinite(n) ? n : fallback;
  };
  const price = (k: string, fallback: number) => {
    const n = Number(fd.get(k));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
  };
  const next: SiteSettings = {
    name: String(fd.get('name') ?? '').trim().slice(0, 40) || DEFAULT_SETTINGS.name,
    tagline: String(fd.get('tagline') ?? '').trim().slice(0, 120),
    whatsapp: String(fd.get('whatsapp') ?? '').trim().slice(0, 20),
    telegram: String(fd.get('telegram') ?? '').trim().slice(0, 60),
    numbersUrl: (() => {
      const v = String(fd.get('numbersUrl') ?? '').trim().slice(0, 200);
      return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v) ? v : '';
    })(),
    boostingUrl: (() => {
      const v = String(fd.get('boostingUrl') ?? '').trim().slice(0, 200);
      return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v) ? v : '';
    })(),
    whatsappChannel: (() => {
      const v = String(fd.get('whatsappChannel') ?? '').trim().slice(0, 120);
      return /^https:\/\/(www\.)?whatsapp\.com\/channel\/[A-Za-z0-9]+$/.test(v) ? v : '';
    })(),
    supportEmail: String(fd.get('supportEmail') ?? '').trim().slice(0, 80),
    announcement: String(fd.get('announcement') ?? '').trim().slice(0, 200),
    prices: {
      STARTER: price('priceSTARTER', current.prices.STARTER),
      STANDARD: price('priceSTANDARD', current.prices.STANDARD),
      PRO: price('pricePRO', current.prices.PRO),
    },
    reportLimit: Math.max(0, Math.round(num('reportLimit', current.reportLimit))),
    reportFee: Math.max(0, Math.round(num('reportFee', current.reportFee))),
    minWithdrawal: Math.max(100, Math.round(num('minWithdrawal', current.minWithdrawal))),
    problemWindowHours: Math.min(720, Math.max(1, Math.round(num('problemWindowHours', current.problemWindowHours)))),
    sellerReplyHours: Math.min(168, Math.max(1, Math.round(num('sellerReplyHours', current.sellerReplyHours)))),
    supplierMarkup: current.supplierMarkup,
    supplierLowBalance: current.supplierLowBalance,
    flutterwave: fd.get('flutterwave') === 'on',
    paystack: fd.get('paystack') === 'on',
    commissionPercent: (() => {
      const n = Number(fd.get('commissionPercent'));
      return Number.isFinite(n) && n >= 0 && n <= 50 ? n : current.commissionPercent;
    })(),
    cashbackPercent: (() => {
      const n = Number(fd.get('cashbackPercent'));
      return Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n * 10) / 10 : current.cashbackPercent;
    })(),
  };
  await prisma.setting.upsert({ where: { key: 'site' }, create: { key: 'site', value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  revalidateTag('settings');
  await logActivity({ actor: 'admin', action: 'settings.saved', detail: 'Updated site settings.' });
  done();
  return { ok: 'Settings saved.' };
}

/* ───────── Customers: block / unblock ───────── */

/** Blocks a buyer (optionally every account with the same email, in every store) and logs them out. */
export async function adminBlockCustomer(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = String(fd.get('id') ?? '');
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 80);
  const note = String(fd.get('note') ?? '').trim().slice(0, 300);
  const why = [reason, note].filter(Boolean).join(' – ');
  if (!why) return { error: 'Choose or write a reason.' };
  const c = await prisma.customer.findUnique({ where: { id }, select: { id: true, email: true, name: true, storeId: true } });
  if (!c) return { error: 'Customer not found.' };
  const everywhere = fd.get('everywhere') === 'on';
  const r = await prisma.customer.updateMany({
    where: everywhere ? { email: c.email, resellerId: null } : { id: c.id },
    data: { banned: true, blockReason: why, blockedAt: new Date(), blockedByAdmin: true, sessionVersion: { increment: 1 } },
  });
  await logActivity({ storeId: c.storeId, actor: 'admin', actorName: admin.name, action: 'customer.blocked', detail: `Blocked ${c.name} (${c.email})${everywhere ? ` in ${r.count} store${r.count === 1 ? '' : 's'}` : ''}: ${why}` });
  revalidatePath('/admin/customers');
  return { ok: `${c.name} is blocked${everywhere && r.count > 1 ? ` in ${r.count} stores` : ''}. Send them a WhatsApp message below if you have their number.` };
}

export async function adminUnblockCustomer(fd: FormData) {
  const admin = await requireAdmin();
  const c = await prisma.customer.findUnique({ where: { id: String(fd.get('id') ?? '') }, select: { id: true, email: true, name: true, storeId: true } });
  if (!c) return;
  const everywhere = fd.get('everywhere') === 'true';
  await prisma.customer.updateMany({
    where: everywhere ? { email: c.email, resellerId: null, blockedByAdmin: true } : { id: c.id },
    data: { banned: false, blockReason: null, blockedAt: null, blockedByAdmin: false },
  });
  await logActivity({ storeId: c.storeId, actor: 'admin', actorName: admin.name, action: 'customer.unblocked', detail: `Unblocked ${c.name} (${c.email}).` });
  revalidatePath('/admin/customers');
}

/** Empties the "Errors visitors hit" list on the Site checker. */
export async function clearSiteErrors() {
  await requireAdmin();
  await prisma.activity.deleteMany({ where: { action: 'site.error' } });
  revalidatePath('/admin/health');
}

/* ───────── Flash deals (admin: any product, e.g. YoungPG items in the official store) ───────── */

export async function adminStartDeal(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const percent = Math.round(Number(fd.get('percent')));
  const hours = Math.round(Number(fd.get('hours')));
  if (!(percent >= 5 && percent <= 90) || !(hours >= 1 && hours <= 72)) return { error: 'Choose a discount and how long.' };
  const before = await prisma.listing.findUnique({ where: { id: String(fd.get('id')) }, select: { id: true, price: true, dealPercent: true, dealEndsAt: true, supplier: true, supplierCost: true } });
  await prisma.listing.update({ where: { id: String(fd.get('id')) }, data: { dealPercent: percent, dealEndsAt: new Date(Date.now() + hours * 3_600_000) } });
  revalidatePath('/admin/supplier');
  if (before) alertSaved([{ id: before.id, price: livePrice(before) }], 'deal');
  revalidatePath('/', 'layout');
  return { ok: `Deal live: ${percent}% off (YoungPG items never go below what YoungPG charges you).` };
}

export async function adminEndDeal(fd: FormData) {
  await requireAdmin();
  await prisma.listing.update({ where: { id: String(fd.get('id')) }, data: { dealPercent: 0, dealEndsAt: null } });
  revalidatePath('/admin/supplier');
  revalidatePath('/', 'layout');
}

/* ───────── ✔ Verified sellers ───────── */

export async function reviewVerification(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get('id') ?? '');
  const approve = fd.get('decision') === 'approve';
  const adminNote = String(fd.get('adminNote') ?? '').trim().slice(0, 300);
  const v = await prisma.verification.findUnique({ where: { id }, include: { store: { select: { id: true, name: true, ownerId: true } } } });
  if (!v || v.status !== 'PENDING') return;
  await prisma.$transaction([
    // The ID photo is only needed for the check: delete it once decided
    prisma.verification.update({ where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', adminNote, reviewedAt: new Date(), idPhoto: null, idPhotoType: null } }),
    ...(approve ? [prisma.store.update({ where: { id: v.storeId }, data: { verified: true, verifiedAt: new Date() } })] : []),
  ]);
  await logActivity({ storeId: v.storeId, actor: 'admin', actorName: admin.name, action: approve ? 'store.verified' : 'store.verification_rejected', detail: approve ? `${v.store.name} is now ✔ Verified.` : `Verification for ${v.store.name} was declined${adminNote ? `: ${adminNote}` : ''}.` });
  notifyUser(v.store.ownerId, approve
    ? { title: '✔ Your store is verified!', body: 'The Verified badge now shows on your store and products.', url: '/dashboard', tag: 'verification' }
    : { title: 'Verification not approved', body: adminNote || 'Open your dashboard to see why and try again.', url: '/dashboard/verify', tag: 'verification' });
  revalidatePath('/admin/verification');
  revalidatePath('/', 'layout');
}

export async function setStoreVerified(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get('storeId') ?? '');
  const on = fd.get('verified') === 'true';
  const st = await prisma.store.update({ where: { id }, data: { verified: on, verifiedAt: on ? new Date() : null }, select: { name: true } });
  await logActivity({ storeId: id, actor: 'admin', actorName: admin.name, action: on ? 'store.verified' : 'store.unverified', detail: `${st.name} ${on ? 'is now ✔ Verified' : 'lost the Verified badge'}.` });
  revalidatePath('/admin/verification');
  revalidatePath('/', 'layout');
}

/** "Send me last week's report now" (Site checker page). */
export async function sendReportNow(_: FormState): Promise<FormState> {
  await requireAdmin();
  const { sendWeeklyReport, reportText } = await import('@/lib/weeklyReport');
  const r = await sendWeeklyReport();
  return { ok: `Sent to your phone: ${reportText(r)}` };
}

/* ───────── Announcements ───────── */

const TONES = ['info', 'success', 'warning', 'promo'];

export async function createAnnouncement(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const title = String(fd.get('title') ?? '').trim().slice(0, 120);
  const body = String(fd.get('body') ?? '').trim().slice(0, 2000);
  const audience = (['ALL', 'BUYERS', 'SELLERS'].includes(String(fd.get('audience'))) ? String(fd.get('audience')) : 'ALL') as 'ALL' | 'BUYERS' | 'SELLERS';
  const tone = TONES.includes(String(fd.get('tone'))) ? String(fd.get('tone')) : 'info';
  const linkUrl = String(fd.get('linkUrl') ?? '').trim().slice(0, 300);
  const linkText = String(fd.get('linkText') ?? '').trim().slice(0, 40);
  const days = Math.round(Number(fd.get('days') ?? 0));
  const pinned = fd.get('pinned') === 'on';
  const push = fd.get('push') === 'on';
  if (title.length < 3) return { error: 'Write a short title.' };
  if (linkUrl && !/^(https?:\/\/|\/)/i.test(linkUrl)) return { error: 'The link must start with https:// or /' };
  const a = await prisma.announcement.create({
    data: { title, body, audience, tone, linkUrl, linkText, pinned, endsAt: days > 0 ? new Date(Date.now() + days * 86_400_000) : null },
  });
  let reached = 0;
  if (push) {
    const { broadcast } = await import('@/lib/push');
    const site = (process.env.SITE_URL ?? 'https://resellersmarketplace.store').replace(/\/$/, '');
    reached = await broadcast(audience, { title: `📢 ${title}`, body: body.slice(0, 140) || 'Tap to read', url: linkUrl.startsWith('http') ? linkUrl : `${site}${linkUrl || '/announcements'}`, tag: `ann-${a.id}` });
    await prisma.announcement.update({ where: { id: a.id }, data: { pushSent: true } });
  }
  await logActivity({ actor: 'admin', action: 'announcement.posted', detail: `Announcement posted (${audience.toLowerCase()}): ${title}` });
  revalidateTag('announcements');
  revalidatePath('/admin/announcements');
  return { ok: `Posted${push ? ` and sent to ${reached} phone${reached === 1 ? '' : 's'}` : ''}.` };
}

export async function endAnnouncement(fd: FormData) {
  await requireAdmin();
  await prisma.announcement.update({ where: { id: String(fd.get('id')) }, data: { endsAt: new Date() } });
  revalidateTag('announcements');
  revalidatePath('/admin/announcements');
}

export async function deleteAnnouncement(fd: FormData) {
  await requireAdmin();
  await prisma.announcement.delete({ where: { id: String(fd.get('id')) } }).catch(() => undefined);
  revalidateTag('announcements');
  revalidatePath('/admin/announcements');
}
