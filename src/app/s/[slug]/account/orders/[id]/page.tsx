import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MessageCircle, Send } from 'lucide-react';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { credentialLine, secretOf } from '@/lib/credentialLine';
import { loadStore } from '@/lib/storePage';
import { getSettings, telegramLink, whatsappLink } from '@/lib/settings';
import OrderView, { orderRef, type OrderStatus } from '@/components/OrderView';
import ProblemPanel from '@/components/ProblemPanel';
import type { CredentialLine } from '@/components/CredentialsBox';

export const metadata = { title: 'Order' };
export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const customer = await requireCustomer(store.id, base);
  const { id } = await params;
  const [o, settings] = await Promise.all([
    prisma.order.findFirst({
      where: { id, customerId: customer.id, storeId: store.id },
      include: {
        listing: { select: { id: true, title: true, platform: true, imageAt: true, categoryId: true } },
        credential: { select: { login: true, secretEnc: true } },
        problem: { include: { replacement: { select: { login: true, secretEnc: true } } } },
      },
    }),
    getSettings(),
  ]);
  if (!o) notFound();

  const status: OrderStatus = o.problem?.status === 'REPLACED' ? 'REPLACED' : o.problem?.status === 'REFUNDED' ? 'REFUNDED' : o.problem && ['OPEN', 'ESCALATED'].includes(o.problem.status) ? 'REPORTED' : 'DELIVERED';
  const lines: CredentialLine[] = [];
  if (o.problem?.replacement) lines.push(credentialLine(o.problem.replacement.login, o.problem.replacement.secretEnc, 'New (replacement)'));
  lines.push(credentialLine(o.credential.login, o.credential.secretEnc, o.problem?.replacement ? 'Original' : undefined));
  const source = o.source === 'api' ? 'API' : o.checkoutId ? 'Online payment' : 'Wallet';

  const ref = orderRef(o.id);
  const msg = `Hello ${store.name}, I need help with my order ${ref} (${o.listing.title}).`;
  const owner = store.whatsapp ? null : await prisma.user.findUnique({ where: { id: store.ownerId }, select: { phone: true } });
  const wa = whatsappLink(store.whatsapp || owner?.phone || '', msg);
  const tg = telegramLink(store.telegram);

  return (
    <div className="container-x py-8">
      <OrderView order={o} status={status} lines={lines} back={{ href: `${base}/account?tab=orders`, label: 'Orders' }} source={source}>
        <section className="card space-y-4 p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-white">Something wrong with this order?</h2>
          <p className="text-sm text-soft">
            Report it below for a replacement or refund, or message the seller. Please include this order reference: <b className="break-all font-mono text-white">{ref}</b>
          </p>
          <ProblemPanel
            mode="store"
            orderId={o.id}
            storeId={store.id}
            base={base}
            reportUntil={new Date(o.createdAt.getTime() + settings.problemWindowHours * 3_600_000)}
            problem={o.problem ? { ...o.problem, replacement: o.problem.replacement ? { login: o.problem.replacement.login, ...secretOf(o.problem.replacement.secretEnc) } : null } : null}
          />
          <div className="grid gap-2">
            <Link href={`${base}/chat?order=${ref}`} className="btn btn-primary w-full">💬 Chat with the seller here</Link>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn w-full bg-whatsapp text-white hover:opacity-90">
                <MessageCircle className="h-5 w-5" aria-hidden="true" /> Message the seller on WhatsApp
              </a>
            )}
            {tg && (
              <a href={tg} target="_blank" rel="noopener noreferrer" className="btn w-full bg-[#2AABEE] text-white hover:opacity-90">
                <Send className="h-5 w-5" aria-hidden="true" /> Telegram
              </a>
            )}
          </div>
        </section>
      </OrderView>
    </div>
  );
}
