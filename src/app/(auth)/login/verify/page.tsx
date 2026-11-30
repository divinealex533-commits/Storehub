import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { verifyLoginCode } from '@/app/actions/auth';
import ActionForm from '@/components/ActionForm';
import { TWO_FACTOR_COOKIE, verifyTwoFactor } from '@/lib/session';

export const metadata = { title: 'Enter your code' };
export const dynamic = 'force-dynamic';

export default async function VerifyCodePage() {
  const pending = await verifyTwoFactor((await cookies()).get(TWO_FACTOR_COOKIE)?.value);
  if (!pending) redirect('/login');
  return (
    <>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/20 text-2xl" aria-hidden="true">🔐</div>
      <h1 className="font-display text-2xl font-bold text-white">Two-step login</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Open your authenticator app and enter the 6-digit code for this site.</p>
      <ActionForm action={verifyLoginCode} submit="Log in" pendingText="Checking…" buttonClass="btn btn-primary w-full">
        <div>
          <label htmlFor="code" className="label">6-digit code</label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            required
            autoFocus
            placeholder="123 456"
            className="input text-center font-mono text-2xl tracking-[0.4em]"
          />
        </div>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted">
        Wrong account? <Link href="/login" className="font-semibold text-accent-text">Start again</Link>
      </p>
    </>
  );
}
