import Link from 'next/link';
import { requireSeller } from '@/lib/auth';
import { naira } from '@/lib/format';

/** Shown on pages that need a higher plan, or when the store isn't active (says exactly why). */
export default async function Locked({ need, live }: { need?: string; live: boolean }) {
  const { store } = await requireSeller();
  let title = `Available on the ${need} plan`;
  let text = `Upgrade to ${need} to unlock this.`;
  let href = '/dashboard/subscribe';
  let cta = 'Upgrade plan';
  if (!live) {
    if (store.reportBlocked) {
      title = 'Your store is paused';
      text = `Customers reported your store too many times. Pay the ${naira(store.reportFeeDue)} fee and it reopens straight away.`;
      href = '/dashboard/reports';
      cta = 'Pay the fee';
    } else if (store.suspended) {
      title = 'Your store is suspended';
      text = 'The admin has suspended your store. Please contact support.';
      href = '/dashboard';
      cta = 'Back to overview';
    } else {
      title = store.activeUntil ? 'Your plan has ended' : 'Your store is not open yet';
      text = 'Choose a plan and pay to open your store and unlock your dashboard.';
      cta = store.activeUntil ? 'Renew plan' : 'Choose a plan';
    }
  }
  return (
    <div className="card flex flex-col items-center gap-3 p-10 text-center">
      <span className="emoji text-4xl" aria-hidden="true">🔒</span>
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <p className="max-w-md text-muted">{text}</p>
      <Link href={href} className="btn btn-primary">{cta}</Link>
    </div>
  );
}
