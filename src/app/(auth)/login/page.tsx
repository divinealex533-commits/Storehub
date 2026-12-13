import Link from 'next/link';
import { login } from '@/app/actions/auth';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';
import ForgotPassword from '@/components/ForgotPassword';
import { prisma } from '@/lib/db';
import { getSettings, whatsappLink } from '@/lib/settings';

export const metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const s = await getSettings();
  const buyerSlug = (await prisma.store.findFirst({ where: { owner: { role: 'ADMIN' } }, orderBy: { createdAt: 'asc' }, select: { slug: true } }))?.slug;
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-white">Log in</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Buyers, sellers and resellers: one login for everyone.</p>
      <ActionForm action={login} submit="Log in" pendingText="Logging in…" buttonClass="btn btn-primary w-full">
        {next && <input type="hidden" name="next" value={next} />}
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </div>
        <label className="flex items-center gap-2 text-sm text-soft">
          <input type="checkbox" name="remember" defaultChecked className="h-4 w-4 accent-accent" /> Keep me logged in
        </label>
      </ActionForm>
      <ForgotPassword who={`the ${s.name} admin`} href={whatsappLink(s.whatsapp, `Hello admin, I forgot my password on ${s.name}. My email is: `)} />
      <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
        <span className="h-px flex-1 bg-line" />New here?<span className="h-px flex-1 bg-line" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link href="/signup?as=buyer" className="btn btn-ghost w-full border-accent/60 text-white hover:bg-accent/10">🛍️ Sign up to buy</Link>
        <Link href="/signup?as=seller" className="btn btn-ghost w-full border-accent/60 text-white hover:bg-accent/10">🏪 Sign up to sell</Link>
      </div>
      {buyerSlug && (
        <p className="mt-4 text-center text-sm text-muted">
          Signed up as a buyer? <Link href={`/s/${buyerSlug}/login`} className="font-semibold text-accent-text">Buyer log in</Link>
        </p>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        Want to resell with our API? <Link href="/api-signup" className="font-semibold text-accent-text">Sign up as a reseller</Link>
      </p>
    </>
  );
}
