import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDate, naira, timeAgo } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { adminBlockCustomer, adminUnblockCustomer } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';
import WhatsAppNotify from '@/components/WhatsAppNotify';

export const metadata = { title: 'Customers' };
export const dynamic = 'force-dynamic';

const REASONS = [
  'Suspected scam or fraud',
  'Payments with fake or stolen cards',
  'Payment reversed (chargeback)',
  'Abusive or threatening behaviour',
  'Reselling or sharing accounts against the rules',
  'Too many false bad log reports',
];

const FILTERS = [
  ['all', 'All'],
  ['blocked', 'Blocked'],
  ['risky', 'Unpaid attempts'],
] as const;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 80);
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : 'all';
  const where: Prisma.CustomerWhereInput = {
    resellerId: null,
    ...(q ? { OR: [{ email: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } : {}),
    ...(f === 'blocked' ? { banned: true } : {}),
    ...(f === 'risky' ? { payments: { some: { status: { in: ['PENDING', 'FAILED'] } } }, orders: { none: {} } } : {}),
  };
  const [s, customers, total, blockedCount] = await Promise.all([
    getSettings(),
    prisma.customer.findMany({
      where,
      orderBy: [{ banned: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        store: { select: { name: true, slug: true } },
        _count: { select: { orders: true } },
        payments: { where: { status: { in: ['PENDING', 'FAILED'] } }, select: { amount: true } },
      },
    }),
    prisma.customer.count({ where: { resellerId: null } }),
    prisma.customer.count({ where: { resellerId: null, banned: true } }),
  ]);
  const spent = customers.length
    ? await prisma.order.groupBy({ by: ['customerId'], where: { customerId: { in: customers.map((c) => c.id) } }, _sum: { amount: true } })
    : [];

  return (
    <>
      <PageTitle title="Customers">Every buyer in every store ({total.toLocaleString()}). Block scammers, message them on WhatsApp, or unblock them.</PageTitle>

      <Help
        steps={[
          'Search by name or email. "Unpaid attempts" shows buyers who tried to pay but never completed a payment and have no orders — often card testers.',
          'Block: pick a reason. They are logged out at once and see the reason if they try to log in. Tick "every store" to block that email everywhere; they also can’t sign up again with it.',
          'After blocking, type their WhatsApp number (or leave it empty and pick the contact in WhatsApp) and tap Message on WhatsApp. The message is ready, edit it if you like.',
          'Unblock gives their account back. A block you place can only be lifted here, not by the seller.',
        ]}
      />

      <section className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={`/admin/customers?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}`} className={`rounded-full border px-3.5 py-1.5 text-sm ${f === k ? 'border-transparent bg-accent text-white' : 'border-line2 text-soft hover:text-white'}`}>
            {label}
            {k === 'blocked' && blockedCount > 0 && <span className="ml-1 text-xs opacity-80">{blockedCount}</span>}
          </Link>
        ))}
        <form className="ml-auto flex w-full max-w-md gap-2 sm:w-auto sm:flex-1">
          <input type="hidden" name="f" value={f} />
          <label htmlFor="cq" className="sr-only">Search customers</label>
          <input id="cq" name="q" defaultValue={q} placeholder="Name or email…" className="input" />
          <button className="btn btn-ghost">Search</button>
        </form>
      </section>

      <section className="space-y-3">
        {customers.map((c) => {
          const total = spent.find((x) => x.customerId === c.id)?._sum.amount ?? 0;
          const unpaid = c.payments.length;
          const msg = c.banned
            ? `Hello ${c.name}, this is ${s.name} support. Your account (${c.email}) has been blocked${c.blockReason ? ` for this reason: ${c.blockReason}` : ''}. If you think this is a mistake, reply to this message.`
            : `Hello ${c.name}, this is ${s.name} support about your account (${c.email}).`;
          return (
            <article key={c.id} className={`card p-4 sm:p-5 ${c.banned ? 'border-danger/40' : ''}`}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">{c.name}</span>
                    {c.banned ? <span className="badge bg-[#3A1520] text-danger">Blocked{c.blockedByAdmin ? ' by you' : ' by seller'}</span> : <span className="badge bg-[#0F3B2C] text-success">Active</span>}
                    {unpaid > 0 && c._count.orders === 0 && <span className="badge bg-[#3D2E0A] text-warn">{unpaid} unpaid attempt{unpaid === 1 ? '' : 's'}</span>}
                  </div>
                  <div className="mt-0.5 break-all text-sm text-soft">{c.email}</div>
                  <div className="mt-1 text-xs text-muted">
                    {c.store.name} · joined {timeAgo(c.createdAt)} · {c._count.orders} order{c._count.orders === 1 ? '' : 's'} · spent {naira(total)} · wallet {naira(c.balance)}
                    {unpaid > 0 && <> · tried to pay {naira(c.payments.reduce((a, p) => a + p.amount, 0))}</>}
                  </div>
                  {c.banned && (
                    <p className="mt-2 rounded-lg bg-[#3A1520]/60 px-3 py-2 text-sm text-soft">
                      <b className="text-danger">Reason:</b> {c.blockReason || 'No reason given'}
                      {c.blockedAt && <span className="text-muted"> · {formatDate(c.blockedAt)}</span>}
                    </p>
                  )}
                </div>
                <Link href={`/admin/payments?q=${encodeURIComponent(c.email)}`} className="btn btn-ghost btn-sm">Payments</Link>
              </div>

              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                {c.banned ? (
                  <form action={adminUnblockCustomer} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="everywhere" value="true" />
                    <SubmitButton className="btn btn-ghost btn-sm" pendingText="Unblocking…">✅ Unblock</SubmitButton>
                    <span className="text-xs text-muted">Gives back every account with this email that you blocked.</span>
                  </form>
                ) : (
                  <details>
                    <summary className="btn btn-sm cursor-pointer list-none border border-danger/50 text-danger hover:bg-danger/10">⛔ Block this customer</summary>
                    <ActionForm action={adminBlockCustomer} submit="Block now" pendingText="Blocking…" className="mt-3 space-y-2" buttonClass="btn btn-sm w-full bg-danger text-white hover:opacity-90">
                      <input type="hidden" name="id" value={c.id} />
                      <label className="block text-xs text-muted">
                        Reason (they see this)
                        <select name="reason" className="input mt-1 py-2 text-sm" defaultValue={unpaid > 0 && c._count.orders === 0 ? REASONS[1] : REASONS[0]}>
                          {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                          <option value="">Other (write below)</option>
                        </select>
                      </label>
                      <label className="block text-xs text-muted">
                        Extra note (optional)
                        <input name="note" maxLength={300} className="input mt-1 py-2 text-sm" placeholder="e.g. 3 failed ₦159,400 card payments in 4 minutes" />
                      </label>
                      <label className="flex items-center gap-2 text-sm text-soft">
                        <input type="checkbox" name="everywhere" defaultChecked className="h-4 w-4 accent-accent" /> Block this email in every store
                      </label>
                    </ActionForm>
                  </details>
                )}
                <details open={c.banned}>
                  <summary className="btn btn-sm cursor-pointer list-none bg-whatsapp/15 text-white">💬 Message on WhatsApp</summary>
                  <div className="mt-3"><WhatsAppNotify message={msg} /></div>
                </details>
              </div>
            </article>
          );
        })}
        {!customers.length && <p className="card p-8 text-center text-muted">{q ? 'No customer matches that search.' : f === 'blocked' ? 'Nobody is blocked.' : 'No customers yet.'}</p>}
      </section>
    </>
  );
}
