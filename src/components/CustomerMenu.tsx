'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, KeyRound, LogOut, MessageCircle, ShoppingBag, User, Wallet, Heart, ShoppingCart } from 'lucide-react';

/** The logged-in buyer's menu in the store header: account pages + log out (works on phones too). */
export default function CustomerMenu({
  name,
  balance,
  base,
  storeId,
  logout,
}: {
  name: string;
  balance: string;
  base: string;
  storeId: string;
  logout: (fd: FormData) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const item = 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-soft hover:bg-white/5 hover:text-white';
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="bg-store btn btn-primary btn-sm gap-1.5">
        <User className="h-4 w-4" aria-hidden="true" />
        <span className="max-w-[7rem] truncate">{name.split(' ')[0]}</span>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-line2 bg-panel p-2 shadow-2xl">
          <div className="border-b border-line px-3 pb-2 pt-1">
            <p className="truncate font-semibold text-white">{name}</p>
            <p className="text-xs text-muted">Wallet: <span className="font-semibold text-white">{balance}</span></p>
          </div>
          <div className="py-1">
            <Link role="menuitem" href={`${base}/account`} className={item}><User className="h-4 w-4" aria-hidden="true" /> My account</Link>
            <Link role="menuitem" href={`${base}/account?tab=orders`} className={item}><KeyRound className="h-4 w-4" aria-hidden="true" /> My orders & logs</Link>
            <Link role="menuitem" href={`${base}/account?tab=wallet`} className={item}><Wallet className="h-4 w-4" aria-hidden="true" /> Top up wallet</Link>
            <Link role="menuitem" href={`${base}/cart`} className={item}><ShoppingCart className="h-4 w-4" aria-hidden="true" /> Cart</Link>
            <Link role="menuitem" href={`${base}/account?tab=saved`} className={item}><Heart className="h-4 w-4" aria-hidden="true" /> Saved</Link>
            <Link role="menuitem" href={`${base}/chat`} className={item}><MessageCircle className="h-4 w-4" aria-hidden="true" /> Messages</Link>
            <Link role="menuitem" href={base || '/'} className={item}><ShoppingBag className="h-4 w-4" aria-hidden="true" /> Shop products</Link>
          </div>
          <form action={logout} className="border-t border-line pt-1">
            <input type="hidden" name="storeId" value={storeId} />
            <input type="hidden" name="base" value={base} />
            <button role="menuitem" className={`${item} w-full text-danger hover:text-danger`}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Log out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
