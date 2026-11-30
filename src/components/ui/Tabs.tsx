import Link from 'next/link';

/** Link-based tabs (each tab is a ?tab= URL, so it works without JavaScript and can be shared). */
export default function Tabs({ tabs, active }: { tabs: { key: string; label: string; href: string; badge?: number | string }[]; active: string }) {
  return (
    <nav aria-label="Sections" className="fade-x -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? 'page' : undefined}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${active === t.key ? 'bg-white/10 text-white shadow-inner' : 'text-soft hover:bg-panel hover:text-white'}`}
        >
          {t.label}
          {t.badge !== undefined && t.badge !== 0 && t.badge !== '' && <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-white">{t.badge}</span>}
        </Link>
      ))}
    </nav>
  );
}
