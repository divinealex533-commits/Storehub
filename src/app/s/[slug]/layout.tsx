import Link from 'next/link';
import { scheduleSupplierSync } from '@/lib/supplierAuto';
import type { CSSProperties, ReactNode } from 'react';
import type { Metadata } from 'next';
import CheckoutReminder, { type Reminder } from '@/components/CheckoutReminder';
import { naira } from '@/lib/format';
import { Home, Search, ShieldCheck, User, Wallet } from 'lucide-react';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { getSettings, telegramLink, whatsappLink } from '@/lib/settings';
import { storeFromParam } from '@/lib/store';
import { loadStore } from '@/lib/storePage';
import { DEFAULT_STORE_ACCENT, storeTier, themeStyleOf } from '@/lib/storeTier';
import { customerLogout } from '@/app/actions/customer';
import CustomerMenu from '@/components/CustomerMenu';
import AnnouncementBar from '@/components/AnnouncementBar';
import { liveAnnouncements } from '@/lib/announcements';
import ContinueAs from '@/components/ContinueAs';
import SalesTicker from '@/components/SalesTicker';
import { cartCount } from '@/lib/cart';
import { levelInfo } from '@/lib/levels';
import { mainSiteBuyer } from '@/lib/buyerStore';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const store = await storeFromParam((await params).slug);
  if (!store) return {};
  return { title: { default: store.name, template: `%s · ${store.name}` }, description: store.bio || store.tagline || undefined };
}

export default async function StoreLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { store, base, f } = await loadStore(params);
  scheduleSupplierSync();
  const [customer, s, owner] = await Promise.all([
    getCustomer(store.id),
    getSettings(),
    prisma.user.findUnique({ where: { id: store.ownerId }, select: { banned: true } }),
  ]);
  // Logged in on the main site but not here: offer one-tap "Continue as …" (main-site addresses only)
  const mainBuyer = !customer && base ? await mainSiteBuyer() : null;
  const continueAs = mainBuyer && mainBuyer.shop.id !== store.id ? mainBuyer.customer : null;
  const wa = whatsappLink(store.whatsapp, `Hello ${store.name}`);
  const tg = telegramLink(store.telegram);
  const tier = f.live ? storeTier(store.plan) : 'basic';
  const premium = tier === 'premium';
  const plus = tier !== 'basic';
  const accent = premium ? store.accentColor : DEFAULT_STORE_ACCENT;
  const closed = !f.live || owner?.banned;
  const home = base || '/';
  const inCart = f.wallet ? await cartCount(store.id) : 0;

  // A buyer who started paying but didn't finish: remind them across the store.
  let reminder: Reminder | null = null;
  if (customer && !closed) {
    const now = new Date();
    const pending = await prisma.checkout.findFirst({
      where: { customerId: customer.id, status: 'AWAITING_PAYMENT', expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: { reference: true, amount: true, quantity: true, expiresAt: true, listing: { select: { title: true } } },
    });
    if (pending) {
      reminder = { kind: 'pending', reference: pending.reference, title: `${pending.quantity > 1 ? `${pending.quantity} × ` : ''}${pending.listing.title}`, amount: naira(pending.amount), href: `${base}/checkout/${pending.reference}`, expiresAt: pending.expiresAt.getTime() };
    } else {
      const lost = await prisma.checkout.findFirst({
        where: { customerId: customer.id, status: 'EXPIRED', createdAt: { gt: new Date(now.getTime() - 24 * 3_600_000) }, listing: { active: true, hiddenByAdmin: false } },
        orderBy: { createdAt: 'desc' },
        select: { reference: true, amount: true, createdAt: true, listingId: true, listing: { select: { title: true } } },
      });
      const boughtSince = lost ? await prisma.order.count({ where: { customerId: customer.id, listingId: lost.listingId, createdAt: { gt: lost.createdAt } } }) : 0;
      if (lost && !boughtSince) reminder = { kind: 'expired', reference: lost.reference, title: lost.listing.title, amount: naira(lost.amount), href: `${base}/p/${lost.listingId}` };
    }
  }
  const site = process.env.SITE_URL ?? '';

  const logo = premium && store.logoAt ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/stores/${store.id}/logo?v=${store.logoAt.getTime()}`} alt="" className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/10" />
  ) : (
    <span aria-hidden="true" className="bg-store flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-lg font-bold text-white shadow-lg shadow-black/30">
      {store.name.slice(0, 1).toUpperCase()}
    </span>
  );

  return (
    <div
      className="store-scope relative flex min-h-screen flex-col"
      data-tier={tier}
      data-style={premium ? themeStyleOf(store.themeStyle) : undefined}
      style={{ '--sa': accent } as CSSProperties}
    >
      {premium && <div aria-hidden="true" className="store-bg pointer-events-none absolute inset-x-0 top-0 h-[900px]" />}

      {premium && store.announcement && !closed && (
        <div className="bg-store relative z-10 overflow-hidden py-2 text-sm font-medium text-white">
          <div className="flex w-max animate-marquee gap-16 whitespace-nowrap">
            {Array.from({ length: 6 }).map((_, i) => <span key={i}>✦ {store.announcement}</span>)}
          </div>
        </div>
      )}

      <header className={`sticky top-0 z-30 border-b backdrop-blur ${premium ? 'border-white/10 bg-ink/70' : 'border-line bg-ink/90'}`}>
        <div className="container-x flex items-center justify-between gap-3 py-3">
          <Link href={home} className="flex min-w-0 items-center gap-2.5">
            {logo}
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-display text-lg font-bold text-white">{store.name}</span>
                {premium && <ShieldCheck className="text-store h-4 w-4 shrink-0" aria-label="Verified premium store" />}
                {store.verified && <span className="shrink-0 rounded-full bg-[#0F3B2C] px-1.5 py-0.5 text-[10px] font-bold text-[#4ADE80]" title="ID checked by Resellers Marketplace">✔ Verified</span>}
                {levelInfo(store.level) && <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${levelInfo(store.level)!.cls}`} title={`${levelInfo(store.level)!.name} seller: earned from real sales and ratings`}>{levelInfo(store.level)!.emoji} {levelInfo(store.level)!.name}</span>}
              </span>
              {plus && <span className="block truncate text-[11px] text-muted">{premium ? 'Premium store · instant delivery' : 'Instant delivery · secure checkout'}</span>}
            </span>
          </Link>

          {!closed && plus && (
            <nav aria-label="Store" className="hidden items-center gap-1 text-sm md:flex">
              <Link href={`${home}#shop`} className="rounded-lg px-3 py-2 font-medium text-soft hover:text-white">Shop</Link>
              {premium && <Link href={`${home}#categories`} className="rounded-lg px-3 py-2 font-medium text-soft hover:text-white">Categories</Link>}
              <Link href={`${home}#reviews`} className="rounded-lg px-3 py-2 font-medium text-soft hover:text-white">Reviews</Link>
              <Link href={`${home}#help`} className="rounded-lg px-3 py-2 font-medium text-soft hover:text-white">Help</Link>
            </nav>
          )}

          {!closed && (
            <nav className="flex shrink-0 items-center gap-2 text-sm">
              {f.wallet && (
                <Link href={`${base}/cart`} aria-label={`Cart, ${inCart} item${inCart === 1 ? '' : 's'}`} className="relative flex h-9 w-9 items-center justify-center rounded-full border border-line2 text-base">
                  <span aria-hidden="true">🛒</span>
                  {inCart > 0 && <span className="bg-store absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">{inCart}</span>}
                </Link>
              )}
              {customer ? (
                <>
                  {plus && f.wallet && (
                    <Link href={`${base}/account?tab=wallet`} className="hidden items-center gap-1.5 rounded-full border border-line2 px-3 py-1.5 font-semibold text-white sm:flex">
                      <Wallet className="text-store h-4 w-4" aria-hidden="true" />₦{(customer.balance / 100).toLocaleString()}
                    </Link>
                  )}
                  <CustomerMenu name={customer.name} balance={`₦${(customer.balance / 100).toLocaleString()}`} base={base} storeId={store.id} logout={customerLogout} />
                </>
              ) : continueAs ? (
                <ContinueAs slug={store.slug} name={continueAs.name} />
              ) : (
                <>
                  <Link href={`${base}/login`} className="rounded-lg px-3 py-2 font-medium text-soft hover:text-white">Log in</Link>
                  <Link href={`${base}/signup`} className="btn btn-primary btn-sm">Sign up</Link>
                </>
              )}
            </nav>
          )}
        </div>
      </header>

      <AnnouncementBar items={await liveAnnouncements('BUYERS')} moreHref={`${process.env.SITE_URL ?? ''}/announcements`} />
      {reminder && <CheckoutReminder r={reminder} />}

      <main className={`relative flex-1 ${plus && !closed ? 'pb-20 md:pb-0' : ''}`}>
        {closed ? (
          <div className="container-x flex flex-col items-center gap-3 py-24 text-center">
            <span className="emoji text-5xl" aria-hidden="true">🔒</span>
            <h1 className="font-display text-3xl font-bold text-white">This store is closed for now</h1>
            <p className="max-w-md text-muted">Please check back soon{wa ? ' or message the seller' : ''}.</p>
            {wa && <a href={wa} className="btn btn-ghost">WhatsApp the seller</a>}
          </div>
        ) : (
          children
        )}
      </main>

      <footer className={`relative border-t py-8 text-sm text-muted ${premium ? 'border-white/10' : 'border-line'} ${plus && !closed ? 'mb-16 md:mb-0' : ''}`}>
        <div className="container-x flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-white">{logo}{store.name}</div>
            {store.bio && plus && <p className="max-w-sm text-muted">{store.bio}</p>}
            <p>© {new Date().getFullYear()} {store.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a>}
            {tg && <a href={tg} target="_blank" rel="noopener noreferrer" className="hover:text-white">Telegram</a>}
            <a href={`${site}/terms`} className="hover:text-white">Terms</a>
            <a href={`${site}/refunds`} className="hover:text-white">Refunds</a>
            <a href={`${site}/privacy`} className="hover:text-white">Privacy</a>
            {!premium && <a href={site || '/'} className="hover:text-white">Powered by {s.name}</a>}
          </div>
        </div>
      </footer>
      {!closed && <SalesTicker store={store.id} base={base} />}

      {/* 3 Months & Yearly: app-style menu at the bottom on phones */}
      {plus && !closed && (
        <nav aria-label="Store menu" className={`fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur md:hidden ${premium ? 'border-white/10 bg-ink/85' : 'border-line bg-ink/95'}`}>
          <div className="grid grid-cols-4 text-[11px] font-medium text-soft">
            {[
              { href: home, label: 'Home', icon: Home },
              { href: `${home}#shop`, label: 'Search', icon: Search },
              { href: f.wallet ? `${base}/account?tab=wallet` : `${base}/account?tab=orders`, label: f.wallet ? 'Wallet' : 'Orders', icon: Wallet },
              { href: customer ? `${base}/account` : `${base}/login`, label: customer ? 'Account' : 'Log in', icon: User },
            ].map((i) => (
              <Link key={i.label} href={i.href} className="flex flex-col items-center gap-1 py-2.5 hover:text-white">
                <i.icon className="h-5 w-5" aria-hidden="true" />
                {i.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
