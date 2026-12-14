import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { timeAgo } from '@/lib/format';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Buyer messages' };
export const dynamic = 'force-dynamic';

export default async function AdminMessages({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const q = (await searchParams).q?.trim().slice(0, 80);
  const chats = await prisma.buyerChat.findMany({
    where: q ? { OR: [{ customer: { email: { contains: q, mode: 'insensitive' } } }, { customer: { name: { contains: q, mode: 'insensitive' } } }, { store: { name: { contains: q, mode: 'insensitive' } } }] } : {},
    orderBy: { lastAt: 'desc' },
    take: 100,
    include: { customer: { select: { name: true } }, store: { select: { name: true } }, messages: { orderBy: { createdAt: 'desc' }, take: 1 }, _count: { select: { messages: true } } },
  });
  return (
    <>
      <PageTitle title="Buyer messages">Every conversation between buyers and sellers. Open one to read it or step in on a dispute.</PageTitle>
      <form className="flex max-w-md gap-2">
        <label htmlFor="mq" className="sr-only">Search</label>
        <input id="mq" name="q" defaultValue={q} placeholder="Buyer, email or store…" className="input" />
        <button className="btn btn-ghost">Search</button>
      </form>
      <section className="card divide-y divide-line">
        {chats.map((c) => (
          <Link key={c.id} href={`/admin/messages/${c.id}`} className="flex items-center gap-3 p-4 hover:bg-white/[0.02]">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2">
                <span className="font-semibold text-white">{c.customer.name}</span>
                <span className="text-xs text-muted">↔ {c.store.name} · {c._count.messages} messages · {timeAgo(c.lastAt)}</span>
              </span>
              <span className="block truncate text-sm text-muted">{c.messages[0]?.body}</span>
            </span>
          </Link>
        ))}
        {!chats.length && <p className="p-8 text-center text-muted">{q ? 'Nothing matches.' : 'No conversations yet.'}</p>}
      </section>
    </>
  );
}
