'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireAdmin, requireSeller } from '@/lib/auth';
import { getCustomer } from '@/lib/customerAuth';
import { notifyCustomer, notifyStoreOwner } from '@/lib/push';
import { rateLimit } from '@/lib/ratelimit';
import type { FormState } from './types';

const clean = (v: FormDataEntryValue | null) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, 1000);

/** Buyer → store. Opens the conversation the first time. */
export async function buyerSend(_: FormState, fd: FormData): Promise<FormState> {
  const storeId = String(fd.get('storeId') ?? '');
  const base = String(fd.get('base') ?? '');
  const c = await getCustomer(storeId);
  if (!c) return { error: 'Log in to send a message.' };
  const body = clean(fd.get('body'));
  if (!body) return { error: 'Type a message.' };
  if (!rateLimit(`chat:b:${c.id}`, 20, 10 * 60_000)) return { error: 'You’re sending messages too fast. Wait a few minutes.' };
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { id: true, name: true } });
  if (!store) return { error: 'Store not found.' };
  const chat = await prisma.buyerChat.upsert({
    where: { storeId_customerId: { storeId, customerId: c.id } },
    create: { storeId, customerId: c.id, sellerUnread: 1, lastAt: new Date() },
    update: { sellerUnread: { increment: 1 }, lastAt: new Date() },
  });
  await prisma.buyerMessage.create({ data: { chatId: chat.id, sender: 'buyer', body } });
  notifyStoreOwner(storeId, { title: `💬 ${c.name} sent a message`, body: body.slice(0, 120), url: `/dashboard/messages/${chat.id}`, tag: `chat-${chat.id}` });
  revalidatePath(`${base}/chat`);
  return { ok: 'Sent' };
}

/** Seller → buyer. */
export async function sellerReply(_: FormState, fd: FormData): Promise<FormState> {
  const { store } = await requireSeller();
  const body = clean(fd.get('body'));
  if (!body) return { error: 'Type a message.' };
  if (!rateLimit(`chat:s:${store.id}`, 60, 10 * 60_000)) return { error: 'Too many messages. Wait a few minutes.' };
  const chat = await prisma.buyerChat.findFirst({ where: { id: String(fd.get('chatId') ?? ''), storeId: store.id } });
  if (!chat) return { error: 'Conversation not found.' };
  await prisma.$transaction([
    prisma.buyerMessage.create({ data: { chatId: chat.id, sender: 'seller', body } }),
    prisma.buyerChat.update({ where: { id: chat.id }, data: { buyerUnread: { increment: 1 }, sellerUnread: 0, lastAt: new Date() } }),
  ]);
  notifyCustomer(chat.customerId, { title: `💬 ${store.name} replied`, body: body.slice(0, 120), url: '/chat', tag: `chat-${chat.id}` });
  revalidatePath(`/dashboard/messages/${chat.id}`);
  return { ok: 'Sent' };
}

/** Admin → buyer and seller (for disputes). */
export async function adminChatReply(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const body = clean(fd.get('body'));
  if (!body) return { error: 'Type a message.' };
  const chat = await prisma.buyerChat.findUnique({ where: { id: String(fd.get('chatId') ?? '') } });
  if (!chat) return { error: 'Conversation not found.' };
  await prisma.$transaction([
    prisma.buyerMessage.create({ data: { chatId: chat.id, sender: 'admin', body } }),
    prisma.buyerChat.update({ where: { id: chat.id }, data: { buyerUnread: { increment: 1 }, sellerUnread: { increment: 1 }, lastAt: new Date() } }),
  ]);
  notifyCustomer(chat.customerId, { title: '💬 Message from the site admin', body: body.slice(0, 120), url: '/chat', tag: `chat-${chat.id}` });
  notifyStoreOwner(chat.storeId, { title: '💬 The admin joined a conversation', body: body.slice(0, 120), url: `/dashboard/messages/${chat.id}`, tag: `chat-${chat.id}` });
  revalidatePath(`/admin/messages/${chat.id}`);
  return { ok: 'Sent' };
}
