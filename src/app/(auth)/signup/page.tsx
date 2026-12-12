import Link from 'next/link';
import { sellerSignup } from '@/app/actions/auth';
import { customerSignup } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';
import StoreFields from '@/components/StoreFields';
import { prisma } from '@/lib/db';
import { features } from '@/lib/plans';

export const metadata = { title: 'Sign up' };
export const dynamic = 'force-dynamic';

/** The site's own store (admin's): buyers who sign up here shop the whole marketplace from it. */
async function buyerStore() {
  const s = await prisma.store.findFirst({
    where: { owner: { role: 'ADMIN' } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, slug: true, plan: true, activeUntil: true, suspended: true, reportBlocked: true },
  });
  return s && features(s).live ? s : null;
}

const Terms = () => (
  <p className="text-xs text-muted">
    By signing up you agree to our <a href="/terms" target="_blank" className="text-accent-text">Terms</a>, <a href="/refunds" target="_blank" className="text-accent-text">Refund Policy</a> and <a href="/privacy" target="_blank" className="text-accent-text">Privacy Policy</a>.
  </p>
);

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ as?: string; name?: string; email?: string }> }) {
  const sp = await searchParams;
  const shop = await buyerStore();
  const as = sp.as === 'buyer' && shop ? 'buyer' : sp.as === 'seller' || !shop ? 'seller' : null;
  const name = sp.name?.slice(0, 60) ?? '';
  const email = sp.email?.slice(0, 120) ?? '';

  // Step 1: choose
  if (!as) {
    return (
      <>
        <h1 className="font-display text-2xl font-bold text-white">Create your account</h1>
        <p className="mb-6 mt-1 text-sm text-muted">What do you want to do?</p>
        <div className="space-y-3">
          <Link href="/signup?as=buyer" className="group flex items-center gap-4 rounded-2xl border border-line2 bg-panel2/60 p-4 transition hover:-translate-y-0.5 hover:border-accent">
            <span className="emoji flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#22C55E] to-[#15803D] text-3xl" aria-hidden="true">🛍️</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-white">Sign up as a buyer</span>
              <span className="mt-0.5 block text-sm text-muted">Buy accounts and logs, fund your wallet, get your login instantly. Free.</span>
            </span>
            <span className="text-xl text-muted transition group-hover:translate-x-1 group-hover:text-white" aria-hidden="true">→</span>
          </Link>
          <Link href="/signup?as=seller" className="group flex items-center gap-4 rounded-2xl border border-line2 bg-panel2/60 p-4 transition hover:-translate-y-0.5 hover:border-accent">
            <span className="emoji flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F97316] to-[#7C3AED] text-3xl" aria-hidden="true">🏪</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-white">Sign up as a seller</span>
              <span className="mt-0.5 block text-sm text-muted">Open your own store, add your logs and get paid. Choose a plan next.</span>
            </span>
            <span className="text-xl text-muted transition group-hover:translate-x-1 group-hover:text-white" aria-hidden="true">→</span>
          </Link>
        </div>
        <p className="mt-6 text-center text-sm text-muted">
          Already have an account? <Link href="/login" className="font-semibold text-accent-text">Log in</Link>
        </p>
      </>
    );
  }

  const Switch = () =>
    shop ? (
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-line bg-panel2/60 p-1 text-sm font-semibold">
        <Link href="/signup?as=buyer" className={`rounded-lg px-3 py-2 text-center transition ${as === 'buyer' ? 'bg-accent text-white' : 'text-muted hover:text-white'}`}>🛍️ Buyer</Link>
        <Link href="/signup?as=seller" className={`rounded-lg px-3 py-2 text-center transition ${as === 'seller' ? 'bg-accent text-white' : 'text-muted hover:text-white'}`}>🏪 Seller</Link>
      </div>
    ) : null;

  // Buyer: a customer account in the site's own store → straight to their dashboard
  if (as === 'buyer' && shop) {
    const base = `/s/${shop.slug}`;
    return (
      <>
        <Switch />
        <h1 className="font-display text-2xl font-bold text-white">Sign up as a buyer</h1>
        <p className="mb-6 mt-1 text-sm text-muted">Free. Fund your wallet and buy with instant delivery.</p>
        <ActionForm action={customerSignup} submit="Create my account" pendingText="Creating…" buttonClass="btn btn-primary w-full">
          <StoreFields storeId={shop.id} base={base} />
          <input type="hidden" name="next" value={`${base}/account`} />
          <div><label htmlFor="name" className="label">Your name</label><input id="name" name="name" autoComplete="name" required defaultValue={name} className="input" /></div>
          <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" autoComplete="email" required defaultValue={email} className="input" /></div>
          <div><label htmlFor="password" className="label">Password</label><PasswordInput id="password" name="password" autoComplete="new-password" minLength={6} required /></div>
          <div><label htmlFor="confirmPassword" className="label">Confirm password</label><PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={6} required placeholder="Type your password again" /></div>
          <Terms />
        </ActionForm>
        <p className="mt-6 text-center text-sm text-muted">
          Already a buyer? <Link href={`${base}/login`} className="font-semibold text-accent-text">Log in</Link>
        </p>
        <p className="mt-2 text-center text-xs text-muted">You can become a seller any time from your dashboard.</p>
      </>
    );
  }

  // Seller: account → plan payment → their store
  return (
    <>
      <Switch />
      <h1 className="font-display text-2xl font-bold text-white">Open your store</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Create your seller account. Next you’ll choose and pay for a plan, then your store opens.</p>
      <ActionForm action={sellerSignup} submit="Create account and choose a plan" pendingText="Creating…" buttonClass="btn btn-primary w-full">
        <div>
          <label htmlFor="name" className="label">Your name</label>
          <input id="name" name="name" autoComplete="name" required defaultValue={name} className="input" />
        </div>
        <div>
          <label htmlFor="storeName" className="label">Store name</label>
          <input id="storeName" name="storeName" required maxLength={40} placeholder="e.g. Divine Logs" className="input" />
        </div>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required defaultValue={email} className="input" />
        </div>
        <div>
          <label htmlFor="phone" className="label">WhatsApp number</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" required placeholder="080…" className="input" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required />
        </div>
        <div><label htmlFor="confirmPassword" className="label">Confirm password</label><PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={8} required placeholder="Type your password again" /></div>
        <Terms />
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted">
        Already selling? <Link href="/login" className="font-semibold text-accent-text">Log in</Link>
      </p>
    </>
  );
}
