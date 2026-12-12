import Link from 'next/link';
import { stockOf } from '@/lib/stock';
import { prisma } from '@/lib/db';
import { naira } from '@/lib/format';
import { setListingHidden } from '@/app/actions/admin';
import ListingThumb from '@/components/ListingThumb';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Products & logs' };
export const dynamic = 'force-dynamic';

const PAGE = 50;

export default async function AdminProducts({ searchParams }: { searchParams: Promise<{ q?: string; store?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim();
  const where = {
    ...(sp.store ? { storeId: sp.store } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' as const } }, { platform: { contains: q, mode: 'insensitive' as const } }, { store: { name: { contains: q, mode: 'insensitive' as const } } }] } : {}),
  };
  const [listings, total, pool] = await Promise.all([
    prisma.listing.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { store: { select: { id: true, name: true, slug: true } }, category: { select: { name: true } }, _count: { select: { orders: true, credentials: { where: { status: 'AVAILABLE' } } } } },
    }),
    prisma.listing.count({ where }),
    prisma.credential.groupBy({ by: ['status'], _count: true }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const n = (s: string) => pool.find((p) => p.status === s)?._count ?? 0;
  const link = (p: number) => `/admin/products?page=${p}${q ? `&q=${encodeURIComponent(q)}` : ''}${sp.store ? `&store=${sp.store}` : ''}`;

  return (
    <>
      <PageTitle title="Products & logs">
        Every product sellers list. Sellers add products and logs from their own Listing pool and Logs pool (the same way as DeeDee’s Marketplace). You can hide anything that breaks the rules.
      </PageTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><div className="text-sm text-muted">Logs available (all stores)</div><div className="font-display text-2xl font-bold text-success">{n('AVAILABLE').toLocaleString()}</div></div>
        <div className="card p-4"><div className="text-sm text-muted">Reserved</div><div className="font-display text-2xl font-bold text-warn">{n('RESERVED').toLocaleString()}</div></div>
        <div className="card p-4"><div className="text-sm text-muted">Sold</div><div className="font-display text-2xl font-bold text-white">{n('SOLD').toLocaleString()}</div></div>
      </div>
      <form role="search" className="flex max-w-md gap-2">
        {sp.store && <input type="hidden" name="store" value={sp.store} />}
        <label htmlFor="q" className="sr-only">Search</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search products or stores…" className="input" />
        {sp.store && <Link href="/admin/products" className="btn btn-ghost shrink-0">All stores</Link>}
      </form>
      <section className="card p-6">
        <div className="table-wrap">
          <table className="data-table min-w-[820px]">
            <thead><tr><th>Product</th><th>Store</th><th>Price</th><th>In stock</th><th>Sold</th><th>Status</th></tr></thead>
            <tbody>
              {listings.map((l) => (
                <tr key={l.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg"><ListingThumb id={l.id} imageAt={l.imageAt} platform={l.platform} categoryId={l.categoryId} className="text-sm" /></div>
                      <div><a href={`/s/${l.store.slug}/p/${l.id}`} target="_blank" rel="noopener noreferrer" className="text-white hover:text-accent-text">{l.title}</a><div className="text-xs text-muted">{l.category?.name ?? 'No category'} · {l.platform}</div></div>
                    </div>
                  </td>
                  <td><Link href={`/admin/products?store=${l.store.id}`} className="text-soft hover:text-white">{l.store.name}</Link></td>
                  <td>{naira(l.price)}</td>
                  <td className={stockOf(l) ? 'text-success' : 'text-danger'}>{stockOf(l)}{l.supplier ? ' (YoungPG)' : ''}</td>
                  <td className="text-soft">{l._count.orders}</td>
                  <td>
                    <form action={setListingHidden}>
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="hidden" value={String(!l.hiddenByAdmin)} />
                      <SubmitButton className={`badge cursor-pointer ${l.hiddenByAdmin ? 'bg-[#3A1520] text-danger' : l.active ? 'bg-[#0F3B2C] text-success' : 'bg-line text-soft'}`} pendingText="…">
                        {l.hiddenByAdmin ? 'Hidden by you · show' : l.active ? 'Live · hide' : 'Off by seller'}
                      </SubmitButton>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!listings.length && <p className="py-8 text-center text-muted">No products.</p>}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={link(page - 1)} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={link(page + 1)} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
