import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSeller } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { naira } from '@/lib/format';
import { sellerReply } from '@/app/actions/chat';
import ChatForm from '@/components/ChatForm';
import ChatThread from '@/components/ChatThread';

export const metadata = { title: 'Conversation' };
export const dynamic = 'force-dynamic';

export default async function SellerThread({ params }: { params: Promise<{ id: string }> }) {
  const { store } = await requireSeller();
  const { id } = await params;
  const chat = await prisma.buyerChat.findFirst({
    where: { id, storeId: store.id },
    include: {
      customer: { select: { name: true, email: true, _count: { select: { orders: true } } } },
      messages: { orderBy: { createdAt: 'asc' }, take: 300 },
    },
  });
  if (!chat) notFound();
  if (chat.sellerUnread) await prisma.buyerChat.update({ where: { id: chat.id }, data: { sellerUnread: 0 } });
  const spent = await prisma.order.aggregate({ where: { customerId: chat.customerId, storeId: store.id }, _sum: { amount: true } });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/dashboard/messages" className="text-sm font-semibold text-accent-text">‹ All messages</Link>
      <div>
        <h1 className="font-display text-2xl font-bold text-white">{chat.customer.name}</h1>
        <p className="text-sm text-muted">{chat.customer.email} · {chat.customer._count.orders} orders · spent {naira(spent._sum.amount ?? 0)}</p>
      </div>
      <ChatThread
        messages={chat.messages}
        me="seller"
        names={{ buyer: chat.customer.name, admin: 'Site admin' }}
        form={<ChatForm action={sellerReply} hidden={{ chatId: chat.id }} placeholder={`Reply to ${chat.customer.name}…`} />}
      />
    </div>
  );
}
