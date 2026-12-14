import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { timeAgo } from '@/lib/format';
import AutoRefresh from '@/components/AutoRefresh';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function SellerMessages() {
  const { store } = await requireSeller();
  const chats = await prisma.buyerChat.findMany({
    where: { storeId: store.id },
    orderBy: { lastAt: 'desc' },
    take: 100,
    include: { customer: { select: { name: true, email: true } }, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  return (
    <>
      <AutoRefresh seconds={15} />
      <PageTitle title="Messages">Buyers asking about products and orders. Reply fast: quick answers sell more.</PageTitle>
      <section className="card divide-y divide-line">
        {chats.map((c) => (
          <Link key={c.id} href={`/dashboard/messages/${c.id}`} className="flex items-center gap-3 p-4 hover:bg-white/[0.02]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/20 font-semibold text-accent-text">{c.customer.name.slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate font-semibold text-white">{c.customer.name}</span>
                <span className="shrink-0 text-xs text-muted">{timeAgo(c.lastAt)}</span>
              </span>
              <span className={`block truncate text-sm ${c.sellerUnread ? 'font-semibold text-white' : 'text-muted'}`}>
                {c.messages[0] ? `${c.messages[0].sender === 'seller' ? 'You: ' : c.messages[0].sender === 'admin' ? 'Admin: ' : ''}${c.messages[0].body}` : ''}
              </span>
            </span>
            {c.sellerUnread > 0 && <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-white">{c.sellerUnread}</span>}
          </Link>
        ))}
        {!chats.length && <p className="p-8 text-center text-muted">No messages yet. Buyers can message you from your products and their orders.</p>}
      </section>
    </>
  );
}
