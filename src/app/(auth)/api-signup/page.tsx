import Link from 'next/link';
import { resellerSignup } from '@/app/actions/auth';
import ActionForm from '@/components/ActionForm';
import PasswordInput from '@/components/PasswordInput';

export const metadata = { title: 'API access' };

export default function ApiSignupPage() {
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-white">Get API access</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Resell products from every store on the marketplace on your own website.</p>
      <ActionForm action={resellerSignup} submit="Create API account" pendingText="Creating…" buttonClass="btn btn-primary w-full">
        <div><label htmlFor="name" className="label">Name or business name</label><input id="name" name="name" required className="input" /></div>
        <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
        <div><label htmlFor="phone" className="label">WhatsApp number</label><input id="phone" name="phone" type="tel" required className="input" /></div>
        <div><label htmlFor="password" className="label">Password</label><PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required /></div>
        <div><label htmlFor="confirmPassword" className="label">Confirm password</label><PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={8} required placeholder="Type your password again" /></div>
        <p className="text-xs text-muted">By signing up you agree to our <a href="/terms" target="_blank" className="text-accent-text">Terms</a>, <a href="/refunds" target="_blank" className="text-accent-text">Refund Policy</a> and <a href="/privacy" target="_blank" className="text-accent-text">Privacy Policy</a>.</p>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account? <Link href="/login" className="font-semibold text-accent-text">Log in</Link> · <Link href="/developers" className="font-semibold text-accent-text">Read the docs</Link>
      </p>
    </>
  );
}
