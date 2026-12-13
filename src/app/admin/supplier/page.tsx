import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { naira, timeAgo } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { SUPPLIER, checkSupplierBalance, supplierConfigured, supplierState } from '@/lib/supplier';
import { recoverSupplierOrders, saveSupplierAlert, saveSupplierMarkup, syncSupplierNow, toggleSupplierProduct } from '@/app/actions/supplier';
import ActionForm from '@/components/ActionForm';
import DealControls from '@/components/DealControls';
import { adminEndDeal, adminStartDeal } from '@/app/actions/admin';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Supplier' };
export const dynamic = 'force-dynamic';

export default async function SupplierPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const q = (await searchParams).q?.trim().slice(0, 80);
  const configured = supplierConfigured();
  const [s, state, balance, products, totals, sold] = await Promise.all([
    getSettings(),
    supplierState(),
    configured ? checkSupplierBalance() : Promise.resolve(null),
    prisma.listing.findMany({
      where: { supplier: SUPPLIER, ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}) },
      orderBy: [{ supplierStock: 'desc' }, { title: 'asc' }],
      take: 300,
      include: { category: { select: { name: true, emoji: true } }, store: { select: { slug: true } }, _count: { select: { orders: true } } },
    }),
    prisma.listing.aggregate({ where: { supplier: SUPPLIER }, _count: true, _sum: { supplierStock: true } }),
    prisma.order.aggregate({ where: { listing: { supplier: SUPPLIER } }, _count: true, _sum: { amount: true } }),
  ]);
  const profit = (sold._count ?? 0) * s.supplierMarkup * 100;
  const low = balance !== null && balance < s.supplierLowBalance * 100;

  return (
    <>
      <PageTitle title="Supplier: YoungPG">Products from youngpgmedia.com.ng, sold in your official store with your markup.</PageTitle>

      {low && (
        <section className="card flex flex-wrap items-center gap-3 border-warn/50 bg-[#3D2E0A]/40 p-5">
          <span className="emoji text-2xl" aria-hidden="true">🔋</span>
          <p className="min-w-0 flex-1 text-sm text-soft">
            <b className="text-warn">Your YoungPG wallet is low ({naira(balance ?? 0)}).</b> When it runs out, customers can’t buy YoungPG products: online payments get refunded to their wallet. Top up on youngpgmedia.com.ng.
          </p>
          <a href="https://youngpgmedia.com.ng" target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">Top up YoungPG</a>
        </section>
      )}

      {!configured && (
        <section className="card space-y-3 border-warn/40 p-6">
          <h2 className="text-lg font-semibold text-white">Connect your YoungPG account</h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-soft">
            <li>On youngpgmedia.com.ng open your <b className="text-white">API dashboard</b> → <b className="text-white">+ New key</b>.</li>
            <li>Tick the scopes <b className="text-white">listings:read, orders:read, orders:write, wallet:read</b>, create it and copy the key (it starts with <code className="font-mono">ypg_</code>).</li>
            <li>In Vercel → your project → <b className="text-white">Settings → Environment Variables</b>, add <code className="font-mono text-white">YPG_API_KEY</code> with that key (tick Sensitive), then redeploy.</li>
            <li>Fund your YoungPG wallet: every sale here is bought from it.</li>
          </ol>
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-5">
          <div className="text-sm text-muted">YoungPG wallet</div>
          <div className={`mt-1 font-display text-2xl font-bold ${low ? 'text-warn' : 'text-white'}`}>{balance === null ? '—' : naira(balance)}</div>
          <div className="mt-1 text-xs text-muted">{low ? 'Low: top up so sales don’t fail' : 'Sales are bought from this'}</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Products</div>
          <div className="mt-1 font-display text-2xl font-bold text-white">{totals._count.toLocaleString()}</div>
          <div className="mt-1 text-xs text-muted">{(totals._sum.supplierStock ?? 0).toLocaleString()} in stock at YoungPG</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Sold here</div>
          <div className="mt-1 font-display text-2xl font-bold text-white">{(sold._count ?? 0).toLocaleString()}</div>
          <div className="mt-1 text-xs text-muted">{naira(sold._sum.amount ?? 0)} in sales</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Your markup profit (approx.)</div>
          <div className="mt-1 font-display text-2xl font-bold text-success">{naira(profit)}</div>
          <div className="mt-1 text-xs text-muted">at the current ₦{s.supplierMarkup.toLocaleString()} markup</div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-4 p-6">
          <h2 className="text-lg font-semibold text-white">Markup</h2>
          <p className="text-sm text-muted">Added to YoungPG’s price on every product. Saving updates all prices immediately.</p>
          <ActionForm action={saveSupplierMarkup} submit="Save and update prices" pendingText="Updating prices…" className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="markup" className="label">Markup per item (₦)</label>
              <input id="markup" name="markup" type="number" min={0} step={50} required defaultValue={s.supplierMarkup} className="input w-44" />
            </div>
          </ActionForm>
          <p className="text-xs text-muted">Example: YoungPG sells at ₦3,000 → your price is ₦{(3000 + s.supplierMarkup).toLocaleString()}.</p>
          <div className="border-t border-line pt-4">
            <h3 className="font-semibold text-white">Low balance alert</h3>
            <p className="mt-1 text-sm text-muted">When your YoungPG wallet drops below this, you get a warning on your phone (turn on notifications on the Overview page) and in the Action centre.</p>
            <ActionForm action={saveSupplierAlert} submit="Save alert" pendingText="Saving…" className="mt-3 flex flex-wrap items-end gap-3" buttonClass="btn btn-ghost">
              <div>
                <label htmlFor="limit" className="label">Warn me below (₦)</label>
                <input id="limit" name="limit" type="number" min={0} step={1000} required defaultValue={s.supplierLowBalance} className="input w-44" />
              </div>
            </ActionForm>
          </div>
        </div>
        <div className="card space-y-4 p-6">
          <h2 className="text-lg font-semibold text-white">Sync</h2>
          <p className="text-sm text-muted">
            New products, prices and stock refresh automatically every 15 minutes while people use the site.{' '}
            {state.lastSync ? <>Last sync {timeAgo(new Date(state.lastSync))}{state.lastCount !== undefined ? ` · ${state.lastCount} products` : ''}.</> : 'Not synced yet.'}
          </p>
          {state.lastError && <p className="rounded-lg bg-[#3A1520] px-3 py-2 text-sm text-danger">Last error: {state.lastError}</p>}
          <div className="flex flex-wrap gap-2">
            <ActionForm action={syncSupplierNow} submit="Sync now" pendingText="Syncing…" className="space-y-2">
              <span className="hidden" />
            </ActionForm>
            <ActionForm action={recoverSupplierOrders} submit="Recover missed orders" pendingText="Checking…" className="space-y-2" buttonClass="btn btn-ghost">
              <span className="hidden" />
            </ActionForm>
          </div>
          <p className="text-xs text-muted">“Recover missed orders” adds accounts from YoungPG orders that never reached the site (for example, if YoungPG was slow during a sale) back into stock.</p>
        </div>
      </section>

      <Help
        steps={[
          'When a customer pays for a YoungPG product, the site buys it from YoungPG with your wallet there and delivers the login instantly.',
          'If YoungPG fails or runs out, the customer is refunded to their wallet (online payments) or told to try again (wallet buys), so nobody pays for nothing.',
          'Products appear in your official store and on the marketplace like any other store. You can hide any product below.',
          'Bad log reports on these products: pressing Replace buys a new one from YoungPG.',
        ]}
      />

      <section className="space-y-3">
        <form className="flex max-w-md gap-2">
          <label htmlFor="sq" className="sr-only">Search products</label>
          <input id="sq" name="q" defaultValue={q} placeholder="Search YoungPG products…" className="input" />
          <button className="btn btn-ghost">Search</button>
        </form>
        <div className="table-wrap">
          <table className="data-table min-w-[820px]">
            <thead>
              <tr><th>Product</th><th>Category</th><th>YoungPG price</th><th>Your price</th><th>Stock</th><th>Sold</th><th></th></tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className={p.active && !p.hiddenByAdmin ? '' : 'opacity-50'}>
                  <td className="max-w-[280px]">
                    <Link href={`/s/${p.store.slug}/p/${p.id}`} className="font-medium text-white hover:underline">{p.title}</Link>
                  </td>
                  <td className="text-soft">{p.category ? `${p.category.emoji} ${p.category.name}` : '—'}</td>
                  <td className="text-soft">{naira(p.supplierCost)}</td>
                  <td className="font-semibold text-white">{naira(p.price)}</td>
                  <td className={p.supplierStock ? 'text-success' : 'text-danger'}>{p.supplierStock.toLocaleString()}</td>
                  <td className="text-soft">{p._count.orders}</td>
                  <td className="min-w-[220px] space-y-2">
                    <form action={toggleSupplierProduct}>
                      <input type="hidden" name="id" value={p.id} />
                      <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">{p.hiddenByAdmin ? 'Show' : 'Hide'}</SubmitButton>
                    </form>
                    <DealControls id={p.id} percent={p.dealPercent} endsAt={p.dealEndsAt} start={adminStartDeal} end={adminEndDeal} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!products.length && <p className="card p-8 text-center text-muted">{configured ? 'No products yet. Press “Sync now”.' : 'Add your YoungPG key to import products.'}</p>}
      </section>
    </>
  );
}
