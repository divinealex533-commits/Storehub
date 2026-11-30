'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type NavItem = { href: string; label: string; icon: string; exact?: boolean; locked?: boolean; badge?: number };

export default function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible">
      {items.map((item) => {
        const active = item.exact ? path === item.href : path === item.href || path.startsWith(item.href + '/');
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`relative flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition ${
              active ? 'bg-gradient-to-r from-accent/25 to-accent/5 text-white' : 'text-soft hover:bg-panel hover:text-white'
            }`}
          >
            {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 hidden w-1 rounded-r-full bg-accent lg:block" />}
            <span aria-hidden="true" className={`emoji flex h-8 w-8 items-center justify-center rounded-lg text-lg leading-none ${active ? 'bg-white/15' : 'bg-white/[0.04]'}`}>
              {item.icon}
            </span>
            <span className="flex-1">{item.label}</span>
            {item.locked && <span className="text-xs" aria-label="needs a higher plan">🔒</span>}
            {!!item.badge && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white">{item.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
