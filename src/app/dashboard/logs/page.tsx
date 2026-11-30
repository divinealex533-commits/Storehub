import Link from 'next/link';
import type { CredentialStatus } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { releaseExpiredCheckouts } from '@/lib/purchase';
import { deleteCredential } from '@/app/actions/seller';
import AddLogsForms from '@/components/AddLogsForms';
import Help from '@/components/Help';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import RevealCell from '@/components/RevealCell';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Logs pool' };
export const dynamic = 'force-dynamic';

const PAGE = 50;

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ listing?: string; status?: string; page?: string; q?: string }> }) {
  const sp = await searchParams;
  const { store } = await requireSeller();
  if (!features(store).live) return <><PageTitle title="Logs pool" /><Locked live={false} /></>;
  await releaseExpiredCheckouts(store.id);

  const page = Math.max(1, Number(sp.page) || 1);
  const status: CredentialStatus | undefined = sp.status === 'AVAILABLE' || sp.status === 'SOLD' || sp.status === 'RESERVED' ? sp.status : undefined;
  const listings = await prisma.listing.findMany({
    where: { storeId: store.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, title: true, platform: true, price: true },
  });
  const listingId = sp.listing && listings.some((l) => l.id === sp.listing) ? sp.listing : undefined;
  const where = {
    storeId: store.id,
    ...(listingId ? { listingId } : {}),
    ...(status ? { status } : {}),
    ...(sp.q ? { login: { contains: sp.q, mode: 'insensitive' as const } } : {}),
  };
  const [creds, total, counts] = await Promise.all([
    prisma.credential.findMany({
      where,
      include: { listing: { select: { title: true, platform: true } }, order: { select: { customer: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
    }),
    prisma.credential.count({ where }),
    prisma.credential.groupBy({ by: ['status'], where: { storeId: store.id }, _count: true }),
  ]);
  const count = (s: CredentialStatus) => counts.find((c) => c.status === s)?._count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ listing: listingId, status, q: sp.q, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `/dashboard/logs${s ? `?${s}` : ''}`;
  };
  const pill = (on: boolean) => `rounded-full border px-3.5 py-2 text-sm font-medium ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;
  const options = listings.map((l) => ({ id: l.id, label: `${l.platform} · ${l.title} (${naira(l.price)})` }));

  return (
    <>
      <PageTitle title="Logs pool">
        Add the account logins you sell. Passwords and details are encrypted, and each buyer only sees what they paid for.
      </PageTitle>

      <Help
        open={count('AVAILABLE') + count('SOLD') === 0}
        steps={[
          'Pick the product the logs are for.',
          <>“Add single”: type one login, its password and any extra details (2FA, recovery email…). “Add multiple”: paste many, one per line, like <span className="font-mono">login:password</span> or <span className="font-mono">login:password:details</span>.</>,
          'Optional preview: a profile link or number customers can see before buying.',
          'Each login is sold once, oldest first. Buyers see the password only after paying.',
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><div className="text-sm text-muted">Available</div><div className="font-display text-2xl font-bold text-success">{count('AVAILABLE').toLocaleString()}</div></div>
        <div className="card p-4"><div className="text-sm text-muted">Held (customer paying)</div><div className="font-display text-2xl font-bold text-warn">{count('RESERVED').toLocaleString()}</div></div>
        <div className="card p-4"><div className="text-sm text-muted">Sold</div><div className="font-display text-2xl font-bold text-white">{count('SOLD').toLocaleString()}</div></div>
      </div>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Add logs pool</h2>
        {listings.length ? (
          <AddLogsForms listings={options} defaultListing={listingId} />
        ) : (
          <p className="text-muted">Create a product in the <Link href="/dashboard/listings" className="font-semibold text-accent-text">listing pool</Link> first.</p>
        )}
      </section>

      <section className="card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">
            Manage logs pool <span className="ml-1 text-sm font-normal text-muted">{total.toLocaleString()} logs</span>
          </h2>
          <form className="w-full sm:w-64" role="search">
            {listingId && <input type="hidden" name="listing" value={listingId} />}
            {status && <input type="hidden" name="status" value={status} />}
            <label htmlFor="q" className="sr-only">Search logins</label>
            <input id="q" name="q" defaultValue={sp.q} placeholder="Search logins…" className="input py-2.5" />
          </form>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          <Link href={qs({ status: undefined, page: undefined })} className={pill(!status)}>All</Link>
          <Link href={qs({ status: 'AVAILABLE', page: undefined })} className={pill(status === 'AVAILABLE')}>Available</Link>
          <Link href={qs({ status: 'RESERVED', page: undefined })} className={pill(status === 'RESERVED')}>Reserved</Link>
          <Link href={qs({ status: 'SOLD', page: undefined })} className={pill(status === 'SOLD')}>Sold</Link>
          <form className="ml-auto flex gap-2">
            {status && <input type="hidden" name="status" value={status} />}
            <label htmlFor="listing-filter" className="sr-only">Product</label>
            <select id="listing-filter" name="listing" defaultValue={listingId ?? ''} className="input py-2 text-sm">
              <option value="">All products</option>
              {listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
            <button className="btn btn-ghost btn-sm">Filter</button>
          </form>
        </div>
        {creds.length ? (
          <div className="table-wrap">
            <table className="data-table min-w-[860px]">
              <thead><tr><th>Product</th><th>Login</th><th>Password</th><th>Status</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {creds.map((c) => (
                  <tr key={c.id}>
                    <td><div className="text-white">{c.listing.title}</div><div className="text-[13px] text-muted">{c.listing.platform}</div></td>
                    <td className="break-all font-mono text-soft">{c.login}{c.previewUrl && <div className="font-sans text-xs text-muted">Preview: {c.previewUrl}</div>}</td>
                    <td><RevealCell id={c.id} /></td>
                    <td>
                      {c.status === 'AVAILABLE' ? <span className="badge bg-[#0F3B2C] text-success">Available</span>
                        : c.status === 'RESERVED' ? <span className="badge bg-[#3D2E0A] text-warn">Reserved</span>
                        : <span className="badge bg-line text-soft">Sold{c.order ? ` to ${c.order.customer.name}` : ''}</span>}
                    </td>
                    <td className="whitespace-nowrap text-muted">{formatDate(c.createdAt)}</td>
                    <td>
                      {c.status === 'AVAILABLE' && (
                        <form action={deleteCredential}>
                          <input type="hidden" name="id" value={c.id} />
                          <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Delete</SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-8 text-center text-muted">No logs match.</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={qs({ page: String(page + 1) })} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
