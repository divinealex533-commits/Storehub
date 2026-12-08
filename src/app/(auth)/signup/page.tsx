import Link from 'next/link';
import { sellerSignup } from '@/app/actions/auth';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';

export const metadata = { title: 'Open a store' };

export default function SignupPage() {
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-white">Open your store</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Create your seller account. Next you’ll choose a plan.</p>
      <ActionForm action={sellerSignup} submit="Create account" pendingText="Creating…" buttonClass="btn btn-primary w-full">
        <div>
          <label htmlFor="name" className="label">Your name</label>
          <input id="name" name="name" autoComplete="name" required className="input" />
        </div>
        <div>
          <label htmlFor="storeName" className="label">Store name</label>
          <input id="storeName" name="storeName" required maxLength={40} placeholder="e.g. Divine Logs" className="input" />
        </div>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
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
        <p className="text-xs text-muted">By signing up you agree to our <a href="/terms" target="_blank" className="text-accent-text">Terms</a>, <a href="/refunds" target="_blank" className="text-accent-text">Refund Policy</a> and <a href="/privacy" target="_blank" className="text-accent-text">Privacy Policy</a>.</p>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted">
        Already selling? <Link href="/login" className="font-semibold text-accent-text">Log in</Link>
      </p>
    </>
  );
}
