import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { getSettings, telegramLink, whatsappLink } from '@/lib/settings';
import { storeFromParam } from '@/lib/store';
import { loadStore } from '@/lib/storePage';
import { customerLogout } from '@/app/actions/customer';
import StoreFields from '@/components/StoreFields';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const store = await storeFromParam((await params).slug);
  if (!store) return {};
  return { title: { default: store.name, template: `%s · ${store.name}` }, description: store.bio || store.tagline || undefined };
}

export default async function StoreLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { store, base, f } = await loadStore(params);
  const [customer, s, owner] = await Promise.all([
    getCustomer(store.id),
    getSettings(),
    prisma.user.findUnique({ where: { id: store.ownerId }, select: { banned: true } }),
  ]);
  const wa = whatsappLink(store.whatsapp, `Hello ${store.name}`);
  const tg = telegramLink(store.telegram);
  const accent = f.theme ? store.accentColor : null;
  const closed = !f.live || owner?.banned;

  return (
    <div className="flex min-h-screen flex-col">
      {accent && (
        <style>{`.store-scope .btn-primary{background:${accent}}.store-scope .btn-primary:hover{filter:brightness(1.1)}.store-scope .text-store{color:${accent}}.store-scope .bg-store{background:${accent}}`}</style>
      )}
      <div className="store-scope flex flex-1 flex-col">
        {f.theme && store.announcement && <div className="bg-store bg-accent px-4 py-2 text-center text-sm font-medium text-white">{store.announcement}</div>}
        <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
          <div className="container-x flex items-center justify-between gap-3 py-3">
            <Link href={base || '/'} className="flex min-w-0 items-center gap-2">
              {f.theme && store.logoAt ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/stores/${store.id}/logo?v=${store.logoAt.getTime()}`} alt="" className="h-9 w-9 rounded-xl object-cover" />
              ) : (
                <span aria-hidden="true" className="bg-store flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent font-display text-lg font-bold text-white">{store.name.slice(0, 1).toUpperCase()}</span>
              )}
              <span className="truncate font-display text-lg font-bold text-white">{store.name}</span>
              {f.theme && <span className="badge bg-[#3D2E0A] text-warn">PRO</span>}
            </Link>
            {!closed && (
              <nav className="flex shrink-0 items-center gap-2 text-sm">
                {customer ? (
                  <>
                    <Link href={`${base}/account`} className="btn btn-primary btn-sm">My account</Link>
                    <form action={customerLogout}>
                      <StoreFields storeId={store.id} base={base} />
                      <button className="rounded-lg px-2 py-2 text-muted hover:text-white">Log out</button>
                    </form>
                  </>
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
        <main className="flex-1">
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
        <footer className="border-t border-line py-6 text-sm text-muted">
          <div className="container-x flex flex-wrap items-center justify-between gap-3">
            <span>© {new Date().getFullYear()} {store.name}</span>
            <div className="flex flex-wrap items-center gap-4">
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a>}
              {tg && <a href={tg} target="_blank" rel="noopener noreferrer" className="hover:text-white">Telegram</a>}
              <a href={`${process.env.SITE_URL ?? ''}/terms`} className="hover:text-white">Terms</a>
              <a href={`${process.env.SITE_URL ?? ''}/refunds`} className="hover:text-white">Refunds</a>
              <a href={`${process.env.SITE_URL ?? ''}/privacy`} className="hover:text-white">Privacy</a>
              {!f.theme && <a href={process.env.SITE_URL ?? '/'} className="hover:text-white">Powered by {s.name}</a>}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
