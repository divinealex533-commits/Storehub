'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';

export type Reminder = {
  kind: 'pending' | 'expired';
  reference: string;
  title: string;
  amount: string;
  href: string;
  /** ms timestamp, pending only */
  expiresAt?: number;
};

const KEY = 'sh_checkout_hidden';

/** "Complete your order" strip for a customer who started paying but didn't finish. */
export default function CheckoutReminder({ r }: { r: Reminder }) {
  const path = usePathname();
  const [hidden, setHidden] = useState(true);
  const [left, setLeft] = useState(() => (r.expiresAt ? r.expiresAt - Date.now() : 0));

  useEffect(() => {
    let gone = false;
    try {
      gone = (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).includes(r.reference);
    } catch {}
    setHidden(gone);
  }, [r.reference]);

  useEffect(() => {
    if (r.kind !== 'pending' || !r.expiresAt) return;
    const t = setInterval(() => setLeft(r.expiresAt! - Date.now()), 1000);
    return () => clearInterval(t);
  }, [r.kind, r.expiresAt]);

  const dismiss = () => {
    setHidden(true);
    try {
      const list = (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).slice(-30);
      localStorage.setItem(KEY, JSON.stringify([...list, r.reference]));
    } catch {}
  };

  // Not on the checkout page itself, and a pending order disappears when its time runs out
  if (hidden || path.includes('/checkout/') || (r.kind === 'pending' && left <= 0)) return null;
  const mins = Math.max(0, Math.floor(left / 60_000));
  const secs = Math.max(0, Math.floor((left % 60_000) / 1000));

  return (
    <div role="status" className={`relative z-20 border-b ${r.kind === 'pending' ? 'border-warn/40 bg-[#3D2E0A]' : 'border-line2 bg-panel2'}`}>
      <div className="container-x flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
        <span className="emoji text-lg" aria-hidden="true">{r.kind === 'pending' ? '⏳' : '🛒'}</span>
        <p className="min-w-0 flex-1 text-sm text-soft">
          {r.kind === 'pending' ? (
            <>
              <b className="text-white">Complete your order:</b> {r.title} ({r.amount}).{' '}
              <span className="font-mono text-warn">{mins}:{String(secs).padStart(2, '0')}</span> left before it’s cancelled.
            </>
          ) : (
            <>
              <b className="text-white">You didn’t finish buying</b> {r.title} ({r.amount}). Still want it?
            </>
          )}
        </p>
        <Link href={r.href} className="bg-store btn btn-primary btn-sm">{r.kind === 'pending' ? 'Pay now' : 'Buy it now'}</Link>
        <button type="button" onClick={dismiss} aria-label="Hide" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
