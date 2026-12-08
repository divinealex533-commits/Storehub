import { prisma } from '@/lib/db';
import Link from 'next/link';
import { formatDate, naira } from '@/lib/format';
import { whatsappLink } from '@/lib/settings';
import { isLive, PLAN_ORDER, PLANS } from '@/lib/plans';
import { adjustStore, setStoreFlag, setUserPassword } from '@/app/actions/admin';
import SetPasswordForm from '@/components/SetPasswordForm';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Sellers & stores' };
export const dynamic = 'force-dynamic';

function Flag({ id, flag, value, on, off, danger }: { id: string; flag: string; value: boolean; on: string; off: string; danger?: boolean }) {
  return (
    <form action={setStoreFlag}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="flag" value={flag} />
      <input type="hidden" name="value" value={String(!value)} />
      <SubmitButton className={`btn btn-sm ${danger && !value ? 'btn-danger' : 'btn-ghost'}`} pendingText="…">{value ? on : off}</SubmitButton>
    </form>
  );
}

export default async function SellersPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  const sp = await searchParams;
  const q = sp.q?.trim();
  const now = new Date();
  const stores = await prisma.store.findMany({
    where: {
      ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { slug: { contains: q, mode: 'insensitive' } }, { owner: { email: { contains: q, mode: 'insensitive' } } }, { owner: { name: { contains: q, mode: 'insensitive' } } }] } : {}),
      ...(sp.filter === 'active' ? { activeUntil: { gt: now }, suspended: false } : sp.filter === 'inactive' ? { OR: [{ activeUntil: null }, { activeUntil: { lte: now } }, { suspended: true }] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      owner: { select: { name: true, email: true, phone: true, banned: true } },
      _count: { select: { listings: true, customers: true, orders: true } },
    },
  });
  const stock = await prisma.credential.groupBy({ by: ['storeId'], where: { status: 'AVAILABLE', storeId: { in: stores.map((s) => s.id) } }, _count: true });

  return (
    <>
      <PageTitle title="Sellers & stores">Every seller and their store. Change plans, add days, feature, suspend or ban.</PageTitle>
      <form className="flex flex-wrap gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search store, seller or email…" className="input max-w-sm" />
        <select name="filter" defaultValue={sp.filter ?? ''} aria-label="Filter" className="input w-40">
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <button className="btn btn-ghost">Search</button>
      </form>
      <section className="space-y-3">
        {stores.map((s) => {
          const live = isLive(s);
          return (
            <div key={s.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-white hover:text-accent-text">{s.name}</a>
                    <span className={`badge ${live ? 'bg-[#0F3B2C] text-success' : 'bg-line text-soft'}`}>{live && s.plan ? PLANS[s.plan].name : s.suspended ? 'Suspended' : 'Inactive'}</span>
                    {s.featured && <span className="badge bg-[#3D2E0A] text-warn">Featured</span>}
                    {s.owner.banned && <span className="badge bg-[#3A1520] text-danger">Seller banned</span>}
                    {s.reportBlocked && <span className="badge bg-[#3A1520] text-danger">Paused by reports</span>}
                    {s.customDomain && <span className="badge bg-[#10294A] text-[#7DB8FF]">{s.customDomain}</span>}
                  </div>
                  <div className="mt-1 text-sm text-muted">{s.owner.name} · {s.owner.email} · {s.owner.phone}</div>
                  <div className="mt-1 text-sm text-soft">
                    {s._count.listings} products · {stock.find((x) => x.storeId === s.id)?._count ?? 0} logs in stock · {s._count.orders} sold · {s._count.customers} customers
                  </div>
                  <div className="text-sm text-soft">Balance {naira(s.balance)} · earned {naira(s.earnedTotal)} · your commission {naira(s.commissionTotal)}</div>
                  <div className="text-xs text-muted">Joined {formatDate(s.createdAt)}{s.activeUntil ? ` · plan ${live ? 'ends' : 'ended'} ${formatDate(s.activeUntil)}` : ''}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {whatsappLink(s.owner.phone) && <a href={whatsappLink(s.owner.phone, `Hello ${s.owner.name}, this is the admin of ${s.name}.`)!} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">WhatsApp</a>}
                  <Link href={`/admin/activity?store=${s.id}`} className="btn btn-ghost btn-sm">Activity</Link>
                  <Flag id={s.id} flag="featured" value={s.featured} on="Unfeature" off="Feature" />
                  <Flag id={s.id} flag="suspended" value={s.suspended} on="Unsuspend" off="Suspend" danger />
                  <Flag id={s.id} flag="banned" value={s.owner.banned} on="Unban seller" off="Ban seller" danger />
                </div>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-accent-text">Change plan / add days</summary>
                <ActionForm action={adjustStore} submit="Save" className="mt-3 flex flex-wrap items-end gap-3" buttonClass="btn btn-primary btn-sm">
                  <input type="hidden" name="id" value={s.id} />
                  <div>
                    <label className="label" htmlFor={`plan-${s.id}`}>Plan</label>
                    <select id={`plan-${s.id}`} name="plan" defaultValue={s.plan ?? 'STARTER'} className="input py-2 text-sm">
                      {PLAN_ORDER.map((p) => <option key={p} value={p}>{PLANS[p].name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`days-${s.id}`}>Add days (minus to remove)</label>
                    <input id={`days-${s.id}`} name="days" type="number" defaultValue={0} className="input w-40 py-2 text-sm" />
                  </div>
                </ActionForm>
              </details>
              <div className="mt-2"><SetPasswordForm action={setUserPassword} id={s.ownerId} min={8} /></div>
            </div>
          );
        })}
        {!stores.length && <p className="card p-10 text-center text-muted">No stores found.</p>}
      </section>
    </>
  );
}
