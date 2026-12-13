import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCustomer } from '@/lib/customerAuth';
import { loadStore } from '@/lib/storePage';
import { customerSignup } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';
import ContinueAs from '@/components/ContinueAs';
import { mainSiteBuyer } from '@/lib/buyerStore';
import StoreFields from '@/components/StoreFields';

export const metadata = { title: 'Sign up' };
export const dynamic = 'force-dynamic';

export default async function CustomerSignup({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ next?: string; ref?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  if (await getCustomer(store.id)) redirect(`${base}/account`);
  const { next, ref } = await searchParams;
  const main = await mainSiteBuyer();
  return (
    <div className="container-x flex justify-center py-12">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-white">Create your account</h1>
        <p className="mb-6 mt-1 text-sm text-muted">Shop at {store.name}.{ref && f.referrals ? ' You were invited by a friend.' : ''}</p>
        {main && main.shop.id !== store.id && base && <div className="mb-5"><ContinueAs slug={store.slug} name={main.customer.name} next={next} variant="card" /></div>}
        <ActionForm action={customerSignup} submit="Sign up" pendingText="Creating…" buttonClass="btn btn-primary w-full">
          <StoreFields storeId={store.id} base={base} />
          {next && <input type="hidden" name="next" value={next} />}
          {ref && f.referrals && <input type="hidden" name="ref" value={ref} />}
          <div><label htmlFor="name" className="label">Name</label><input id="name" name="name" autoComplete="name" required className="input" /></div>
          <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
          <div><label htmlFor="password" className="label">Password</label><PasswordInput id="password" name="password" autoComplete="new-password" minLength={6} required /></div>
          <div><label htmlFor="confirmPassword" className="label">Confirm password</label><PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={6} required placeholder="Type your password again" /></div>
          <p className="text-xs text-muted">By signing up you agree to the <a href={`${process.env.SITE_URL ?? ''}/terms`} target="_blank" className="text-accent-text">Terms</a>, <a href={`${process.env.SITE_URL ?? ''}/refunds`} target="_blank" className="text-accent-text">Refund Policy</a> and <a href={`${process.env.SITE_URL ?? ''}/privacy`} target="_blank" className="text-accent-text">Privacy Policy</a>.</p>
        </ActionForm>
        <p className="mt-6 text-center text-sm text-muted">
          Have an account? <Link href={`${base}/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-accent-text">Log in</Link>
        </p>
      </div>
    </div>
  );
}
