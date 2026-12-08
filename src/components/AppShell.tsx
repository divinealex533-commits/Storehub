import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import MobileNav from './MobileNav';
import SideNav, { type NavItem } from './SideNav';
import Logo from './Logo';

export default function AppShell({
  items,
  title,
  subtitle,
  badge,
  homeHref,
  siteName,
  children,
}: {
  items: NavItem[];
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  homeHref: string;
  siteName: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <MobileNav items={items} title={title} subtitle={subtitle} />
            <Link href={homeHref} className="flex items-center gap-2">
              <Logo name={siteName} />
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold text-white">{title}</div>
              {subtitle && <div className="text-xs text-muted">{subtitle}</div>}
            </div>
            {badge}
            <a href="/api/auth/logout" className="btn btn-ghost btn-sm" aria-label="Log out">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Log out</span>
            </a>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[240px_1fr]">
        <aside className="hidden max-h-[calc(100vh-6rem)] overflow-y-auto pb-6 lg:sticky lg:top-20 lg:block lg:self-start">
          <SideNav items={items} />
        </aside>
        <main className="min-w-0 space-y-6">{children}</main>
      </div>
    </div>
  );
}
