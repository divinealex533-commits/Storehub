import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatDate } from '@/lib/format';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Activity log' };
export const dynamic = 'force-dynamic';

const PAGE = 100;
const WHO = { admin: ['You', 'bg-accent text-white'], seller: ['Seller', 'bg-[#10294A] text-[#7DB8FF]'], customer: ['Customer', 'bg-[#0F3B2C] text-success'], system: ['Automatic', 'bg-line text-soft'] } as const;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ who?: string; store?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const who = sp.who && sp.who in WHO ? sp.who : undefined;
  const where = { ...(who ? { actor: who } : {}), ...(sp.store ? { storeId: sp.store } : {}) };
  const [items, total, storeName] = await Promise.all([
    prisma.activity.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE, include: { store: { select: { id: true, name: true } } } }),
    prisma.activity.count({ where }),
    sp.store ? prisma.store.findUnique({ where: { id: sp.store }, select: { name: true } }) : Promise.resolve(null),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ who, store: sp.store, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/activity${s ? `?${s}` : ''}`;
  };
  const pill = (on: boolean) => `rounded-full border px-3.5 py-2 text-sm font-medium ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;

  return (
    <>
      <PageTitle title="Activity log">Everything that happens on the site, newest first{storeName ? ` · ${storeName.name}` : ''}.</PageTitle>
      <div className="flex flex-wrap gap-2">
        <Link href={qs({ who: undefined, page: undefined })} className={pill(!who)}>All</Link>
        {Object.entries(WHO).map(([k, [label]]) => <Link key={k} href={qs({ who: k, page: undefined })} className={pill(who === k)}>{label}</Link>)}
        {sp.store && <Link href={qs({ store: undefined, page: undefined })} className="px-2 py-2 text-sm text-accent-text">All stores ×</Link>}
      </div>
      <section className="card p-6">
        {items.length ? (
          <ul className="divide-y divide-line">
            {items.map((a) => {
              const [label, cls] = WHO[a.actor as keyof typeof WHO] ?? WHO.system;
              return (
                <li key={a.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
                  <span className="w-28 shrink-0 text-muted">{formatDate(a.createdAt)}</span>
                  <span className={`badge ${cls}`}>{label}</span>
                  <span className="min-w-0 flex-1 text-soft">{a.detail}</span>
                  {a.store && !sp.store && <Link href={qs({ store: a.store.id, page: undefined })} className="text-xs text-accent-text">{a.store.name}</Link>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">Nothing yet.</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn btn-ghost btn-sm">← Newer</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={qs({ page: String(page + 1) })} className="btn btn-ghost btn-sm">Older →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
