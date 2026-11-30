import Link from 'next/link';
import { login } from '@/app/actions/auth';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';

export const metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-white">Seller log in</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Log in to your seller dashboard.</p>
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
      <p className="mt-6 text-center text-sm text-muted">
        New here? <Link href="/signup" className="font-semibold text-accent-text">Open a store</Link>
      </p>
    </>
  );
}
