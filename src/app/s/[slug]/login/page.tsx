import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCustomer } from '@/lib/customerAuth';
import { loadStore } from '@/lib/storePage';
import { customerLogin } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';
import ContinueAs from '@/components/ContinueAs';
import { mainSiteBuyer } from '@/lib/buyerStore';
import ForgotPassword from '@/components/ForgotPassword';
import { prisma } from '@/lib/db';
import { telegramLink, whatsappLink } from '@/lib/settings';
import StoreFields from '@/components/StoreFields';

export const metadata = { title: 'Log in' };
export const dynamic = 'force-dynamic';

export default async function CustomerLogin({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ next?: string; have?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  if (await getCustomer(store.id)) redirect(`${base}/account`);
  const { next, have } = await searchParams;
  const main = await mainSiteBuyer();
  // Every seller looks after their own customers, so the customer texts this store's owner.
  const msg = `Hello ${store.name}, I forgot my password. My email is: `;
  const owner = store.whatsapp || store.telegram ? null : await prisma.user.findUnique({ where: { id: store.ownerId }, select: { phone: true } });
  const contact = whatsappLink(store.whatsapp, msg) ?? telegramLink(store.telegram) ?? (owner ? whatsappLink(owner.phone, msg) : null);
  const viaTelegram = !store.whatsapp && !!store.telegram;
  return (
    <div className="container-x flex justify-center py-12">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-white">Log in to {store.name}</h1>
        <p className="mb-6 mt-1 text-sm text-muted">Your account on this store.</p>
        {have && <p className="mb-5 rounded-xl bg-[#3D2E0A]/60 px-4 py-3 text-sm text-soft">You already have a separate account in this store with that email. Log in with its password below.</p>}
        {!have && main && main.shop.id !== store.id && base && <div className="mb-5"><ContinueAs slug={store.slug} name={main.customer.name} next={next} variant="card" /></div>}
        <ActionForm action={customerLogin} submit="Log in" pendingText="Logging in…" buttonClass="btn btn-primary w-full">
          <StoreFields storeId={store.id} base={base} />
          {next && <input type="hidden" name="next" value={next} />}
          <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
          <div><label htmlFor="password" className="label">Password</label><PasswordInput id="password" name="password" autoComplete="current-password" required /></div>
          <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" name="remember" defaultChecked className="h-4 w-4 accent-accent" /> Keep me logged in</label>
        </ActionForm>
        <ForgotPassword who={`${store.name} (the seller)`} href={contact} label={viaTelegram ? 'Message on Telegram' : 'Message on WhatsApp'} />
        <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
          <span className="h-px flex-1 bg-line" />No account?<span className="h-px flex-1 bg-line" />
        </div>
        <Link href={`${base}/signup${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="btn btn-ghost w-full text-white">Sign up, it’s free</Link>
      </div>
    </div>
  );
}
