import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { creditCustomer, toggleBanCustomer } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Locked from '@/components/Locked';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Users pool' };
export const dynamic = 'force-dynamic';

const PAGE = 40;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const sp = await searchParams;
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.live) return <><PageTitle title="Users pool" /><Locked live={false} /></>;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.trim();
  const where = {
    storeId: store.id,
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { email: { contains: q, mode: 'insensitive' as const } }] } : {}),
  };
  const [customers, total, wallets] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { _count: { select: { orders: true, referrals: true } }, referredBy: { select: { name: true } } },
    }),
    prisma.customer.count({ where }),
    prisma.customer.aggregate({ where: { storeId: store.id }, _sum: { balance: true } }),
  ]);
  const spent = await prisma.order.groupBy({ by: ['customerId'], where: { customerId: { in: customers.map((c) => c.id) } }, _sum: { amount: true } });
  const spentOf = (id: string) => spent.find((s) => s.customerId === id)?._sum.amount ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <>
      <PageTitle title="Users pool" action={<a href="/api/export/customers" className="btn btn-ghost btn-sm">⬇ Download CSV</a>}>
        Everyone who has an account on your store.{f.wallet ? ` Wallet balances held: ${naira(wallets._sum.balance ?? 0)}.` : ''}
      </PageTitle>
      <Help steps={[
        'Everyone who signs up on your store appears here.',
        'Block someone to stop them logging in and buying.',
        ...(f.wallet ? ['“Adjust wallet” gives a customer credit from your own earnings balance (use minus to take it back).'] : []),
      ]} />
      <form role="search" className="max-w-sm">
        <label htmlFor="q" className="sr-only">Search customers</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search name or email…" className="input" />
      </form>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">{total.toLocaleString()} customer{total === 1 ? '' : 's'}</h2>
        {customers.length ? (
          <ul className="divide-y divide-line">
            {customers.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-4 py-4">
                <div className="min-w-[200px] flex-1">
                  <div className="font-semibold text-white">{c.name} {c.banned && <span className="badge ml-1 bg-[#3A1520] text-danger">Blocked</span>}</div>
                  <div className="text-sm text-muted">{c.email} · joined {formatDate(c.createdAt)}</div>
                  <div className="mt-1 text-sm text-soft">
                    {c._count.orders} order{c._count.orders === 1 ? '' : 's'} · spent {naira(spentOf(c.id))}
                    {f.referrals && ` · ${c._count.referrals} referral${c._count.referrals === 1 ? '' : 's'}`}
                    {c.referredBy && ` · invited by ${c.referredBy.name}`}
                  </div>
                </div>
                {f.wallet && (
                  <div className="text-right">
                    <div className="text-xs text-muted">Wallet</div>
                    <div className="font-display text-lg font-bold text-white">{naira(c.balance)}</div>
                  </div>
                )}
                <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto">
                  {f.wallet && (
                    <details>
                      <summary className="btn btn-ghost btn-sm cursor-pointer list-none">Adjust wallet</summary>
                      <ActionForm action={creditCustomer} submit="Save" pendingText="…" className="mt-2 w-64 space-y-2" buttonClass="btn btn-primary btn-sm w-full" resetOnOk>
                        <input type="hidden" name="id" value={c.id} />
                        <input name="amount" type="number" step="any" required placeholder="₦ amount (from your balance; −500 to take back)" className="input py-2 text-sm" />
                        <input name="reason" placeholder="Reason (customer sees this)" className="input py-2 text-sm" />
                      </ActionForm>
                    </details>
                  )}
                  <form action={toggleBanCustomer}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="banned" value={String(!c.banned)} />
                    <SubmitButton className={c.banned ? 'btn btn-ghost btn-sm' : 'btn btn-danger btn-sm'} pendingText="…">{c.banned ? 'Unblock' : 'Block'}</SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No customers yet. Share your store link to get your first one.</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={`?page=${page - 1}${q ? `&q=${encodeURIComponent(q)}` : ''}`} className="btn btn-ghost btn-sm">← Previous</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={`?page=${page + 1}${q ? `&q=${encodeURIComponent(q)}` : ''}`} className="btn btn-ghost btn-sm">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
