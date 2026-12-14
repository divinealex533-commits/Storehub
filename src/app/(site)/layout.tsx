import Link from 'next/link';
import { scheduleSupplierSync } from '@/lib/supplierAuto';
import { MessageCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import FloatingContact from '@/components/FloatingContact';
import SalesTicker from '@/components/SalesTicker';
import Logo from '@/components/Logo';
import { getSession } from '@/lib/auth';
import { mainSiteBuyer } from '@/lib/buyerStore';
import { customerLogout } from '@/app/actions/customer';
import CustomerMenu from '@/components/CustomerMenu';
import AnnouncementBar from '@/components/AnnouncementBar';
import { liveAnnouncements } from '@/lib/announcements';
import { getSettings, telegramLink, whatsappLink } from '@/lib/settings';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  scheduleSupplierSync();
  const [s, session] = await Promise.all([getSettings(), getSession()]);
  // A buyer (account in the site's own store) stays logged in across the whole site
  const buyer = session ? null : await mainSiteBuyer();
  const announcements = await liveAnnouncements(...(session?.role === 'USER' || session?.role === 'ADMIN' ? (['BUYERS', 'SELLERS'] as const) : (['BUYERS'] as const)));
  const wa = whatsappLink(s.whatsapp);
  const tg = telegramLink(s.telegram);
  return (
    <div className="flex min-h-screen flex-col">
      {s.announcement && <div className="bg-accent px-4 py-2 text-center text-sm font-medium text-white">{s.announcement}</div>}
      <AnnouncementBar items={announcements} />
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
            ) : buyer ? (
              <CustomerMenu name={buyer.customer.name} balance={`₦${(buyer.customer.balance / 100).toLocaleString()}`} base={buyer.base} storeId={buyer.shop.id} logout={customerLogout} />
            ) : (
              <>
                <Link href="/login" className="rounded-lg px-2.5 py-2 font-medium text-soft hover:text-white">Log in</Link>
                <Link href="/signup" className="btn btn-primary btn-sm">Sign up</Link>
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
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                Join our WhatsApp channel
              </a>
            )}
            <a href="/developers" className="hover:text-white">API for resellers</a>
            {s.numbersUrl && <a href={s.numbersUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">Buy numbers</a>}
            {s.boostingUrl && <a href={s.boostingUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">Boosting</a>}
            <Link href="/announcements" className="hover:text-white">📢 News</Link>
            <Link href="/terms" className="hover:text-white">Terms</Link>
            <Link href="/refunds" className="hover:text-white">Refunds</Link>
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a>}
            {tg && <a href={tg} target="_blank" rel="noopener noreferrer" className="hover:text-white">Telegram</a>}
            {s.supportEmail && <a href={`mailto:${s.supportEmail}`} className="hover:text-white">{s.supportEmail}</a>}
          </div>
        </div>
      </footer>
      <SalesTicker />
      {wa && <FloatingContact link={whatsappLink(s.whatsapp, `Hello ${s.name}, I need help.`)!} />}
    </div>
  );
}
