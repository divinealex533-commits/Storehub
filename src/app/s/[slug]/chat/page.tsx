import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { loadStore } from '@/lib/storePage';
import { buyerSend } from '@/app/actions/chat';
import ChatForm from '@/components/ChatForm';
import ChatThread from '@/components/ChatThread';

export const metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function BuyerChatPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ about?: string; order?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const sp = await searchParams;
  const customer = await requireCustomer(store.id, base, `${base}/chat`);
  const chat = await prisma.buyerChat.findUnique({
    where: { storeId_customerId: { storeId: store.id, customerId: customer.id } },
    include: { messages: { orderBy: { createdAt: 'asc' }, take: 300 } },
  });
  if (chat?.buyerUnread) await prisma.buyerChat.update({ where: { id: chat.id }, data: { buyerUnread: 0 } });

  let initial = '';
  if (sp.about) {
    const l = await prisma.listing.findFirst({ where: { id: sp.about, storeId: store.id }, select: { title: true } });
    if (l) initial = `Hi, about “${l.title.slice(0, 80)}”: `;
  } else if (sp.order) {
    initial = `Hi, about my order ${sp.order.slice(0, 30)}: `;
  }

  return (
    <div className="container-x max-w-2xl space-y-4 py-8">
      <Link href={`${base}/account`} className="text-sm font-semibold text-accent-text">‹ My account</Link>
      <div>
        <h1 className="font-display text-2xl font-bold text-white">💬 Chat with {store.name}</h1>
        <p className="mt-1 text-sm text-muted">Ask about a product or an order. The seller gets a notification and replies here. Never share passwords or pay outside the site.</p>
      </div>
      <ChatThread
        messages={chat?.messages ?? []}
        me="buyer"
        names={{ seller: store.name, admin: 'Site admin' }}
        empty="No messages yet. Ask the seller anything 👋"
        form={<ChatForm action={buyerSend} hidden={{ storeId: store.id, base }} initial={initial} placeholder={`Message ${store.name}…`} />}
      />
    </div>
  );
}
