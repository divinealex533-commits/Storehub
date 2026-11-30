import { requireSeller } from '@/lib/auth';
import { features } from '@/lib/plans';
import Chat from '@/components/Chat';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Sellers chat' };
export const dynamic = 'force-dynamic';

export default async function ChatPage() {
  const { store } = await requireSeller();
  if (!features(store).live) return <><PageTitle title="Sellers chat" /><Locked live={false} /></>;
  return (
    <>
      <PageTitle title="Sellers chat">Talk with other sellers in the group, or message someone privately. Be respectful: the admin can see and remove messages.</PageTitle>
      <Chat />
    </>
  );
}
