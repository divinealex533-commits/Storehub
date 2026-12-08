import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira, timeAgo } from '@/lib/format';
import { features } from '@/lib/plans';
import { daily, windowStart } from '@/lib/series';
import { creditCustomer, setCustomerPassword, toggleBanCustomer } from '@/app/actions/seller';
import SetPasswordForm from '@/components/SetPasswordForm';
import ActionForm from '@/components/ActionForm';
import Locked from '@/components/Locked';
import SubmitButton from '@/components/SubmitButton';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import Kpi, { pctChange } from '@/components/ui/Kpi';

export const metadata = { title: 'Users pool' };
export const dynamic = 'force-dynamic';

const PAGE = 30;
const SEGMENTS = {
  all: 'Everyone',
  buyers: 'Buyers',
  repeat: 'Repeat buyers',
  never: 'Never bought',
  wallet: 'Money in wallet',
  new: 'New (30 days)',
  blocked: 'Blocked',
} as const;
type Segment = keyof typeof SEGMENTS;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; seg?: string; sort?: string }> }) {
  const sp = await searchParams;
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.live) return <Locked live={false} />;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim();
  const seg: Segment = sp.seg && sp.seg in SEGMENTS ? (sp.seg as Segment) : 'all';
  const sort = sp.sort === 'spend' || sp.sort === 'balance' ? sp.sort : 'new';
  const from30 = windowStart(30);

  // Customers who bought, with how much and how often (used for segments, sorting and the leaderboard)
  const spendRows = await prisma.order.groupBy({ by: ['customerId'], where: { storeId: store.id }, _sum: { amount: true }, _count: true, _max: { createdAt: true } });
  const spend = new Map(spendRows.map((r) => [r.customerId, r]));
  const buyerIds = spendRows.map((r) => r.customerId);
  const repeatIds = spendRows.filter((r) => r._count > 1).map((r) => r.customerId);

  const segWhere: Prisma.CustomerWhereInput =
    seg === 'buyers' ? { id: { in: buyerIds } }
    : seg === 'repeat' ? { id: { in: repeatIds } }
    : seg === 'never' ? { id: { notIn: buyerIds } }
    : seg === 'wallet' ? { balance: { gt: 0 } }
    : seg === 'new' ? { createdAt: { gte: from30 } }
    : seg === 'blocked' ? { banned: true }
    : {};
  const where: Prisma.CustomerWhereInput = {
    storeId: store.id,
    ...segWhere,
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {}),
  };

  // Sorting by spend happens over the matching ids (spend lives on orders)
  let customers;
  const total = await prisma.customer.count({ where });
  const include = { _count: { select: { orders: true, referrals: true } }, referredBy: { select: { name: true } } } as const;
  if (sort === 'spend') {
    const ids = (await prisma.customer.findMany({ where, select: { id: true } })).map((c) => c.id);
    const ordered = ids.sort((a, b) => (spend.get(b)?._sum.amount ?? 0) - (spend.get(a)?._sum.amount ?? 0)).slice((page - 1) * PAGE, page * PAGE);
    const rows = await prisma.customer.findMany({ where: { id: { in: ordered } }, include });
    customers = ordered.map((id) => rows.find((r) => r.id === id)!).filter(Boolean);
  } else {
    customers = await prisma.customer.findMany({ where, include, orderBy: sort === 'balance' ? { balance: 'desc' } : { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE });
  }

  const [all, newCount, prevNew, walletSum, signups] = await Promise.all([
    prisma.customer.count({ where: { storeId: store.id } }),
    prisma.customer.count({ where: { storeId: store.id, createdAt: { gte: from30 } } }),
    prisma.customer.count({ where: { storeId: store.id, createdAt: { gte: new Date(from30.getTime() - 30 * 86_400_000), lt: from30 } } }),
    prisma.customer.aggregate({ where: { storeId: store.id }, _sum: { balance: true } }),
    prisma.customer.findMany({ where: { storeId: store.id, createdAt: { gte: from30 } }, select: { createdAt: true } }),
  ]);
  const lifetime = spendRows.reduce((a, r) => a + (r._sum.amount ?? 0), 0);
  const repeatRate = buyerIds.length ? Math.round((repeatIds.length / buyerIds.length) * 100) : 0;
  const top = [...spendRows].sort((a, b) => (b._sum.amount ?? 0) - (a._sum.amount ?? 0)).slice(0, 5);
  const topNames = await prisma.customer.findMany({ where: { id: { in: top.map((t) => t.customerId) } }, select: { id: true, name: true } });
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ seg: seg === 'all' ? undefined : seg, sort: sort === 'new' ? undefined : sort, q, ...over })) if (v) p.set(k, v);
    const str = p.toString();
    return `/dashboard/customers${str ? `?${str}` : ''}`;
  };
  const pill = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${on ? 'border-accent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`;
  const segCount: Partial<Record<Segment, number>> = { buyers: buyerIds.length, repeat: repeatIds.length, new: newCount };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Users pool</h1>
          <p className="mt-1 text-muted">Everyone with an account on your store: who buys, how much, and how often.</p>
        </div>
        <a href="/api/export/customers" className="btn btn-ghost btn-sm">⬇ CSV</a>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="👥" label="Customers" value={all.toLocaleString()} hint={`${buyerIds.length} have bought`} />
        <Kpi icon="✨" label="New (30 days)" value={newCount.toLocaleString()} change={pctChange(newCount, prevNew)} trend={daily(signups, 30, (c) => c.createdAt).map((d) => d.value)} color="#A855F7" />
        <Kpi icon="🔁" label="Repeat buyers" value={`${repeatRate}%`} hint={`${repeatIds.length} bought more than once`} />
        <Kpi icon={f.wallet ? '👛' : '💵'} label={f.wallet ? 'Wallet money held' : 'Lifetime sales'} value={naira(f.wallet ? walletSum._sum.balance ?? 0 : lifetime)} hint={f.wallet ? `Lifetime sales ${naira(lifetime)}` : undefined} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_300px]">
        <section className="card overflow-hidden">
          <div className="space-y-3 border-b border-line p-4">
            <div className="fade-x flex gap-2 overflow-x-auto pb-1">
              {(Object.keys(SEGMENTS) as Segment[]).filter((k) => k !== 'wallet' || f.wallet).map((k) => (
                <Link key={k} href={qs({ seg: k === 'all' ? undefined : k, page: undefined })} className={pill(seg === k)}>
                  {SEGMENTS[k]}{segCount[k] !== undefined && <span className="ml-1.5 opacity-70">{segCount[k]}</span>}
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <form role="search" className="min-w-[200px] flex-1">
                {seg !== 'all' && <input type="hidden" name="seg" value={seg} />}
                {sort !== 'new' && <input type="hidden" name="sort" value={sort} />}
                <label htmlFor="q" className="sr-only">Search customers</label>
                <input id="q" name="q" defaultValue={q} placeholder="Search name or email…" className="input py-2.5" />
              </form>
              <div className="flex rounded-xl border border-line2 p-1 text-sm">
                {(['new', 'spend', ...(f.wallet ? ['balance'] : [])] as const).map((k) => (
                  <Link key={k} href={qs({ sort: k === 'new' ? undefined : k, page: undefined })} className={`rounded-lg px-3 py-1.5 font-medium ${sort === k ? 'bg-white/10 text-white' : 'text-soft hover:text-white'}`}>
                    {k === 'new' ? 'Newest' : k === 'spend' ? 'Top spend' : 'Wallet'}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {customers.length ? (
            <ul className="divide-y divide-line">
              {customers.map((c) => {
                const st = spend.get(c.id);
                const spent = st?._sum.amount ?? 0;
                const orders = st?._count ?? 0;
                const tier = spent >= 100_000_00 ? ['VIP', 'bg-[#3D2E0A] text-warn'] : orders > 1 ? ['Repeat', 'bg-[#0F3B2C] text-success'] : orders === 1 ? ['Buyer', 'bg-[#10294A] text-[#7DB8FF]'] : null;
                const api = Boolean(c.resellerId);
                return (
                  <li key={c.id} className="p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar name={c.name} size={42} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-white">{c.name}</span>
                          {tier && <span className={`badge ${tier[1]}`}>{tier[0]}</span>}
                          {api && <span className="badge bg-[#10294A] text-[#7DB8FF]">API reseller</span>}
                          {c.banned && <span className="badge bg-[#3A1520] text-danger">Blocked</span>}
                        </div>
                        <div className="truncate text-sm text-muted">{api ? 'Buys through the marketplace API' : c.email} · joined {timeAgo(c.createdAt)}</div>
                      </div>
                      <div className="grid grid-cols-3 gap-4 text-right text-sm sm:gap-6">
                        <div><div className="text-xs text-muted">Spent</div><div className="font-semibold text-white">{naira(spent)}</div></div>
                        <div><div className="text-xs text-muted">Orders</div><div className="font-semibold text-white">{orders}</div></div>
                        <div><div className="text-xs text-muted">{f.wallet ? 'Wallet' : 'Last order'}</div><div className="font-semibold text-white">{f.wallet ? naira(c.balance) : st?._max.createdAt ? timeAgo(st._max.createdAt) : '—'}</div></div>
                      </div>
                    </div>
                    <details className="group mt-2 pl-[54px]">
                      <summary className="cursor-pointer list-none text-xs font-semibold text-accent-text">Details & actions <span className="group-open:hidden">↓</span><span className="hidden group-open:inline">↑</span></summary>
                      <div className="mt-3 grid gap-4 rounded-xl border border-line bg-panel2/50 p-4 text-sm lg:grid-cols-2">
                        <dl className="space-y-1.5">
                          <div className="flex justify-between"><dt className="text-muted">Joined</dt><dd className="text-soft">{formatDate(c.createdAt)}</dd></div>
                          <div className="flex justify-between"><dt className="text-muted">Last order</dt><dd className="text-soft">{st?._max.createdAt ? formatDate(st._max.createdAt) : 'Never'}</dd></div>
                          <div className="flex justify-between"><dt className="text-muted">Average order</dt><dd className="text-soft">{orders ? naira(Math.round(spent / orders)) : '—'}</dd></div>
                          {f.referrals && <div className="flex justify-between"><dt className="text-muted">Friends invited</dt><dd className="text-soft">{c._count.referrals}</dd></div>}
                          {c.referredBy && <div className="flex justify-between"><dt className="text-muted">Invited by</dt><dd className="text-soft">{c.referredBy.name}</dd></div>}
                        </dl>
                        <div className="flex flex-wrap items-start gap-2">
                          {f.wallet && !api && (
                            <ActionForm action={creditCustomer} submit="Adjust wallet" pendingText="…" className="w-full space-y-2" buttonClass="btn btn-primary btn-sm" resetOnOk>
                              <input type="hidden" name="id" value={c.id} />
                              <div className="flex gap-2">
                                <input name="amount" type="number" step="any" required placeholder="₦ (minus to take back)" aria-label="Amount" className="input py-2 text-sm" />
                                <input name="reason" placeholder="Reason" aria-label="Reason" className="input py-2 text-sm" />
                              </div>
                              <p className="text-xs text-muted">Credit comes from your own earnings balance.</p>
                            </ActionForm>
                          )}
                          {!api && (
                            <form action={toggleBanCustomer}>
                              <input type="hidden" name="id" value={c.id} />
                              <input type="hidden" name="banned" value={String(!c.banned)} />
                              <SubmitButton className={c.banned ? 'btn btn-ghost btn-sm' : 'btn btn-danger btn-sm'} pendingText="…">{c.banned ? 'Unblock' : 'Block customer'}</SubmitButton>
                            </form>
                          )}
                          <Link href={`/dashboard/orders?q=${encodeURIComponent(api ? c.name : c.email)}&range=all`} className="btn btn-ghost btn-sm">See their orders</Link>
                          {!api && <SetPasswordForm action={setCustomerPassword} id={c.id} min={6} />}
                        </div>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="👥" title={q || seg !== 'all' ? 'Nobody matches' : 'No customers yet'} text={q || seg !== 'all' ? 'Try another filter.' : 'Share your store link to get your first customer.'} />
          )}
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between border-t border-line p-4 text-sm">
              {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
              <span className="text-muted">Page {page} of {pages}</span>
              {page < pages ? <Link href={qs({ page: String(page + 1) })} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
            </nav>
          )}
        </section>

        <aside className="space-y-5">
          <section className="card p-5">
            <h2 className="mb-4 font-semibold text-white">🏆 Top customers</h2>
            {top.length ? (
              <ol className="space-y-3">
                {top.map((t, i) => {
                  const name = topNames.find((n) => n.id === t.customerId)?.name ?? 'Customer';
                  return (
                    <li key={t.customerId} className="flex items-center gap-3">
                      <span className={`w-5 text-center text-sm font-bold ${i === 0 ? 'text-warn' : 'text-muted'}`}>{i + 1}</span>
                      <Avatar name={name} size={30} />
                      <div className="min-w-0 flex-1"><div className="truncate text-sm text-white">{name}</div><div className="text-xs text-muted">{t._count} order{t._count === 1 ? '' : 's'}</div></div>
                      <span className="text-sm font-semibold text-success">{naira(t._sum.amount ?? 0)}</span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-sm text-muted">Your best customers appear here.</p>
            )}
          </section>
          <section className="card p-5 text-sm">
            <h2 className="mb-3 font-semibold text-white">💡 Grow your users pool</h2>
            <ul className="space-y-2 text-soft">
              <li>• Share your store link on WhatsApp status and Telegram.</li>
              {f.referrals ? <li>• Your referral bonus is {store.referralPercent}%: customers earn for inviting friends.</li> : <li>• The 3-month plan adds wallets and referrals.</li>}
              {f.coupons ? <li>• Send repeat buyers a coupon from <Link href="/dashboard/coupons" className="text-accent-text">Coupons</Link>.</li> : <li>• The yearly plan adds coupons for loyal customers.</li>}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
