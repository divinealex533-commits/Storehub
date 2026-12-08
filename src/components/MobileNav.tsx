'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import SideNav, { type NavItem } from './SideNav';

/** Phones and tablets: a ☰ button that slides the menu in from the side. */
export default function MobileNav({ items, title, subtitle }: { items: NavItem[]; title: string; subtitle?: string }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const path = usePathname();
  const waiting = items.reduce((a, i) => a + (i.badge ?? 0), 0);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-line2 text-white lg:hidden"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
        {waiting > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">{waiting}</span>}
      </button>
      {mounted && createPortal(
      <div className={`fixed inset-0 z-[100] h-[100dvh] lg:hidden ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
        <div className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOpen(false)} />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className={`absolute inset-y-0 left-0 flex h-full w-[85%] max-w-[320px] flex-col border-r border-line bg-ink shadow-2xl transition-transform duration-200 ${open ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-line p-4">
            <div className="min-w-0">
              <div className="truncate font-semibold text-white">{title}</div>
              {subtitle && <div className="truncate text-xs text-muted">{subtitle}</div>}
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{open && <SideNav items={items} onNavigate={() => setOpen(false)} />}</div>
          <a href="/api/auth/logout" className="m-3 rounded-xl border border-line2 px-4 py-3 text-center text-sm font-semibold text-soft hover:text-white">Log out</a>
        </aside>
      </div>,
      document.body,
      )}
    </>
  );
}
