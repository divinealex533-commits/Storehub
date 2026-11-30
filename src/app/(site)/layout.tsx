import Link from 'next/link';
import type { ReactNode } from 'react';
import Logo from '@/components/Logo';
import { getSession } from '@/lib/auth';
import { getSettings, telegramLink, whatsappLink } from '@/lib/settings';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [s, session] = await Promise.all([getSettings(), getSession()]);
  const wa = whatsappLink(s.whatsapp);
  const tg = telegramLink(s.telegram);
  return (
    <div className="flex min-h-screen flex-col">
      {s.announcement && <div className="bg-accent px-4 py-2 text-center text-sm font-medium text-white">{s.announcement}</div>}
      <header className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur">
        <div className="container-x flex items-center justify-between gap-3 py-3">
          <Link href="/" className="shrink-0"><Logo name={s.name} /></Link>
          <nav className="flex items-center gap-1 whitespace-nowrap text-sm sm:gap-2">
            <Link href="/marketplace" className="hidden rounded-lg px-3 py-2 font-medium text-soft hover:text-white sm:block">Marketplace</Link>
            <Link href="/#plans" className="hidden rounded-lg px-3 py-2 font-medium text-soft hover:text-white md:block">Plans</Link>
            <Link href="/developers" className="hidden rounded-lg px-3 py-2 font-medium text-soft hover:text-white md:block">API</Link>
            <Link href="/#faq" className="hidden rounded-lg px-3 py-2 font-medium text-soft hover:text-white lg:block">FAQ</Link>
            {session ? (
              <Link href={session.role === 'ADMIN' ? '/admin' : session.role === 'RESELLER' ? '/reseller' : '/dashboard'} className="btn btn-primary btn-sm">Dashboard</Link>
            ) : (
              <>
                <Link href="/login" className="rounded-lg px-2.5 py-2 font-medium text-soft hover:text-white">Log in</Link>
                <Link href="/signup" className="btn btn-primary btn-sm">Start selling</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t border-line py-8 text-sm text-muted">
        <div className="container-x flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2"><Logo name={s.name} tagline className="h-14 w-auto" /><div>© {new Date().getFullYear()} {s.name}</div></div>
          <div className="flex flex-wrap items-center gap-4">
            {s.whatsappChannel && (
              <a href={s.whatsappChannel} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 font-semibold text-white hover:bg-[#1ebe5b]">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2Zm5.8 14.03c-.24.68-1.42 1.3-1.95 1.35-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.93-4.66-4.11-.13-.18-1.11-1.48-1.11-2.83 0-1.34.7-2 .95-2.28.25-.27.55-.34.73-.34l.52.01c.17.01.4-.06.62.48.24.56.8 1.93.87 2.07.07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.28-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.23.61-.14.25.09 1.59.75 1.86.89.27.14.45.2.52.32.07.11.07.66-.17 1.34Z"/></svg>
                Join our WhatsApp channel
              </a>
            )}
            <a href="/developers" className="hover:text-white">API for resellers</a>
            <Link href="/terms" className="hover:text-white">Terms</Link>
            <Link href="/refunds" className="hover:text-white">Refunds</Link>
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a>}
            {tg && <a href={tg} target="_blank" rel="noopener noreferrer" className="hover:text-white">Telegram</a>}
            {s.supportEmail && <a href={`mailto:${s.supportEmail}`} className="hover:text-white">{s.supportEmail}</a>}
          </div>
        </div>
      </footer>
    </div>
  );
}
