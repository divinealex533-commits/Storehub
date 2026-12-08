'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

type Welcome = { kind: 'seller-signup' | 'customer-signup' | 'reseller-signup' | 'login'; name: string; place?: string };

const COOKIE = 'sh_welcome';

function readAndClear(): Welcome | null {
  const raw = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  document.cookie = `${COOKIE}=; Max-Age=0; path=/`;
  try {
    const w = JSON.parse(decodeURIComponent(decodeURIComponent(raw.slice(COOKIE.length + 1)))) as Welcome;
    return typeof w?.name === 'string' && typeof w?.kind === 'string' ? w : null;
  } catch {
    return null;
  }
}

const TEXT: Record<Welcome['kind'], (w: Welcome) => { emoji: string; title: string; body: string; cta: string }> = {
  'seller-signup': (w) => ({
    emoji: '🎉',
    title: `Welcome, ${w.name}!`,
    body: `Your store${w.place ? ` “${w.place}”` : ''} has been created. Pick a plan to open it and start selling.`,
    cta: 'Let’s go',
  }),
  'customer-signup': (w) => ({
    emoji: '🎉',
    title: `Welcome to ${w.place ?? 'the store'}, ${w.name}!`,
    body: 'Your account is ready. Top up your wallet or pick a product: logins are delivered instantly.',
    cta: 'Start shopping',
  }),
  'reseller-signup': (w) => ({
    emoji: '🚀',
    title: `Welcome, ${w.name}!`,
    body: 'Your reseller account is ready. Top up your API wallet and request an API key to start selling.',
    cta: 'Get started',
  }),
  login: (w) => ({
    emoji: '👋',
    title: `Welcome back, ${w.name}!`,
    body: w.place ? `Good to see you again at ${w.place}.` : 'Good to see you again.',
    cta: 'Continue',
  }),
};

/** A one-time "Welcome" pop-up after signing up, opening a store or logging in. */
export default function WelcomePopup({ channel = '', siteName = '' }: { channel?: string; siteName?: string }) {
  const [w, setW] = useState<Welcome | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  // Check after every page change: signing up / logging in moves to a new page without a full reload.
  useEffect(() => {
    const found = readAndClear();
    if (found) setW(found);
  }, [pathname]);
  useEffect(() => {
    if (!w) return;
    btn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setW(null);
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => setW(null), 15000);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [w]);

  if (!w || !TEXT[w.kind]) return null;
  const t = TEXT[w.kind](w);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setW(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        onClick={(e) => e.stopPropagation()}
        className="welcome-pop relative w-full max-w-sm overflow-hidden rounded-3xl border border-line2 bg-panel p-7 text-center shadow-2xl"
      >
        <div aria-hidden="true" className="store-glow absolute inset-0 opacity-70" />
        <div className="relative">
          <div className="welcome-emoji mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-white/[0.06] text-5xl">
            <span className="emoji">{t.emoji}</span>
          </div>
          <h2 id="welcome-title" className="mt-5 font-display text-2xl font-bold text-white">{t.title}</h2>
          <p className="mt-2 text-soft">{t.body}</p>
          <button ref={btn} type="button" onClick={() => setW(null)} className="btn btn-primary mt-6 w-full">{t.cta}</button>
          {channel && (
            <a
              href={channel}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setW(null)}
              className="btn mt-3 w-full bg-[#25D366] font-semibold text-white hover:bg-[#1ebe5b]"
            >
              Join our WhatsApp channel
            </a>
          )}
          {channel && <p className="mt-3 text-xs text-muted">Get new products, deals and updates{siteName ? ` from ${siteName}` : ''} first.</p>}
        </div>
      </div>
    </div>
  );
}
