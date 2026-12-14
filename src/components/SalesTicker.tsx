'use client';

import { useEffect, useState } from 'react';

type Sale = { id: string; title: string; platform: string; at: number; slug: string; qty: number };

function ago(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return `${h} hour${h === 1 ? '' : 's'} ago`;
}

const KEY = 'sh_ticker_off';

/**
 * 🟢 "Someone just bought…" popup from REAL recent orders (no names). Shows one every ~25s for 6s.
 * `store` limits it to one store; `base` is that store's link prefix ("" on its own domain).
 */
export default function SalesTicker({ store, base }: { store?: string; base?: string }) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [i, setI] = useState(-1);
  const [off, setOff] = useState(true);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY)) return;
    } catch {
      // storage blocked: still show
    }
    setOff(false);
    let alive = true;
    const load = () =>
      fetch(`/api/recent-sales${store ? `?store=${store}` : ''}`)
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((d: { items: Sale[] }) => alive && setSales(d.items ?? []))
        .catch(() => undefined);
    void load();
    const refresh = setInterval(load, 120_000);
    return () => {
      alive = false;
      clearInterval(refresh);
    };
  }, [store]);

  useEffect(() => {
    if (off || !sales.length) return;
    let n = 0;
    const first = setTimeout(() => setI(0), 8_000);
    const cycle = setInterval(() => {
      n = (n + 1) % sales.length;
      setI(n);
    }, 25_000);
    return () => {
      clearTimeout(first);
      clearInterval(cycle);
    };
  }, [sales, off]);

  useEffect(() => {
    if (i < 0) return;
    const t = setTimeout(() => setI(-1), 6_000);
    return () => clearTimeout(t);
  }, [i]);

  const s = i >= 0 ? sales[i] : null;
  if (off || !s) return null;
  const href = store ? `${base ?? ''}/p/${s.id}` : `/s/${s.slug}/p/${s.id}`;
  return (
    <div role="status" className="fixed bottom-24 left-3 z-40 w-[min(320px,calc(100vw-24px))] animate-[welcomeIn_.4s_ease-out] md:bottom-5 print:hidden">
      <div className="relative flex items-center gap-3 rounded-2xl border border-line2 bg-panel/95 p-3 pr-8 shadow-xl shadow-black/40 backdrop-blur">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
        </span>
        <a href={href} className="min-w-0 text-sm leading-snug">
          <span className="text-muted">Someone just bought{s.qty > 1 ? ` ${s.qty} ×` : ''}</span>
          <span className="block truncate font-semibold text-white">{s.title}</span>
          <span className="text-xs text-muted">{s.platform} · {ago(Date.now() - s.at)}</span>
        </a>
        <button
          type="button"
          aria-label="Hide recent purchases"
          onClick={() => {
            setOff(true);
            try {
              sessionStorage.setItem(KEY, '1');
            } catch {
              // ignore
            }
          }}
          className="absolute right-2 top-2 rounded p-1 text-xs text-muted hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
