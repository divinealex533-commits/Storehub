import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { adminChatReply } from '@/app/actions/chat';
import ChatForm from '@/components/ChatForm';
import ChatThread from '@/components/ChatThread';

export const metadata = { title: 'Conversation' };
export const dynamic = 'force-dynamic';

export default async function AdminThread({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const chat = await prisma.buyerChat.findUnique({
    where: { id },
    include: { customer: { select: { name: true, email: true } }, store: { select: { name: true, slug: true } }, messages: { orderBy: { createdAt: 'asc' }, take: 500 } },
  });
  if (!chat) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/admin/messages" className="text-sm font-semibold text-accent-text">‹ All conversations</Link>
      <div>
        <h1 className="font-display text-2xl font-bold text-white">{chat.customer.name} ↔ {chat.store.name}</h1>
        <p className="text-sm text-muted">{chat.customer.email} · <Link href={`/admin/customers?q=${encodeURIComponent(chat.customer.email)}`} className="text-accent-text">Customer</Link> · <Link href={`/s/${chat.store.slug}`} className="text-accent-text">Store</Link></p>
      </div>
      <ChatThread
        messages={chat.messages}
        me="admin"
        names={{ buyer: chat.customer.name, seller: chat.store.name }}
        form={<ChatForm action={adminChatReply} hidden={{ chatId: chat.id }} placeholder="Reply as the site admin (both of them see it)…" />}
      />
    </div>
  );
}
