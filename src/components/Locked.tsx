import Link from 'next/link';

/** Shown on pages that need a higher plan (or an active store). */
export default function Locked({ need, live }: { need?: string; live: boolean }) {
  return (
    <div className="card flex flex-col items-center gap-3 p-10 text-center">
      <span className="emoji text-4xl" aria-hidden="true">🔒</span>
      <h2 className="text-lg font-semibold text-white">{live ? `Available on the ${need} plan` : 'Your store is not active'}</h2>
      <p className="max-w-md text-muted">
        {live ? `Upgrade to ${need} to unlock this.` : 'Subscribe to a plan to open your store and unlock your dashboard.'}
      </p>
      <Link href="/dashboard/subscribe" className="btn btn-primary">{live ? 'Upgrade plan' : 'Choose a plan'}</Link>
    </div>
  );
}
