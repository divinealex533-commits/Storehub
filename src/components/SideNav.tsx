'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type NavItem = { href: string; label: string; icon: string; exact?: boolean; locked?: boolean; badge?: number; group?: string };

/** The menu: a vertical list, grouped under small headings when items have a `group`. */
export default function SideNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const path = usePathname();
  let lastGroup: string | undefined;
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((item) => {
        const active = item.exact ? path === item.href : path === item.href || path.startsWith(item.href + '/');
        const heading = item.group && item.group !== lastGroup ? item.group : null;
        lastGroup = item.group ?? lastGroup;
        return (
          <div key={item.href}>
            {heading && <div className="px-3 pb-1.5 pt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-muted first:pt-0">{heading}</div>}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`relative flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition ${
                active ? 'bg-gradient-to-r from-accent/25 to-accent/5 text-white' : 'text-soft hover:bg-panel hover:text-white'
              }`}
            >
              {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-accent" />}
              <span aria-hidden="true" className={`emoji flex h-8 w-8 items-center justify-center rounded-lg text-lg leading-none ${active ? 'bg-white/15' : 'bg-white/[0.04]'}`}>
                {item.icon}
              </span>
              <span className="flex-1">{item.label}</span>
              {item.locked && <span className="text-xs" aria-label="needs a higher plan">🔒</span>}
              {!!item.badge && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white">{item.badge}</span>}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
