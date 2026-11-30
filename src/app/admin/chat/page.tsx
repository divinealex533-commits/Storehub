import { prisma } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { deleteChatMessage } from '@/app/actions/admin';
import Chat from '@/components/Chat';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Sellers chat' };
export const dynamic = 'force-dynamic';

export default async function AdminChat() {
  const recent = await prisma.chatMessage.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 60,
    include: { sender: { select: { name: true, store: { select: { name: true } } } } },
  });
  return (
    <>
      <PageTitle title="Sellers chat">Join the sellers’ group, message any seller privately, and remove messages that break the rules.</PageTitle>
      <Chat />
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Moderate: latest messages (all rooms)</h2>
        {recent.length ? (
          <ul className="divide-y divide-line">
            {recent.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <div className="text-muted">
                    <b className="text-soft">{m.sender.name}</b>{m.sender.store ? ` (${m.sender.store.name})` : ''} · {m.room === 'general' ? '# All sellers' : 'Private'} · {formatDate(m.createdAt)}
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-white">{m.body}</p>
                </div>
                <form action={deleteChatMessage}>
                  <input type="hidden" name="id" value={m.id} />
                  <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Remove</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">No messages yet.</p>
        )}
      </section>
    </>
  );
}
