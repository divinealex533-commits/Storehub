import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { features } from '@/lib/plans';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Reseller API' };
export const dynamic = 'force-dynamic';

export default async function ApiPage() {
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.api) return <><PageTitle title="Reseller API" /><Locked live={f.live} need="Yearly" /></>;
  const keys = await prisma.storeApiKey.findMany({
    where: { storeId: store.id },
    orderBy: { createdAt: 'desc' },
    include: { customer: { select: { name: true, email: true } } },
  });
  const base = process.env.SITE_URL ?? '';

  return (
    <>
      <PageTitle title="Reseller API">
        Your customers can connect their own websites to your store. They create a key in My account → API, top up their wallet, and buy through the API.
      </PageTitle>
      <section className="card space-y-3 p-6 text-sm">
        <h2 className="text-lg font-semibold text-white">Endpoints</h2>
        <p className="text-muted">Send the key as <code className="font-mono text-soft">Authorization: Bearer shk_…</code></p>
        <pre className="overflow-x-auto rounded-xl bg-[#070B17] p-4 font-mono text-[13px] text-soft">{`GET  ${base}/api/store/v1/products   → your products, prices (₦) and stock
GET  ${base}/api/store/v1/balance    → the customer's wallet balance
POST ${base}/api/store/v1/orders     → buy: {"productId":"…","quantity":1,"coupon":"OPTIONAL"}
GET  ${base}/api/store/v1/orders     → their last 50 orders with logins`}</pre>
      </section>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Customer keys</h2>
        {keys.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Customer</th><th>Key</th><th>Last used</th><th>Status</th></tr></thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td><div className="text-white">{k.customer.name}</div><div className="text-xs text-muted">{k.customer.email}</div></td>
                    <td className="font-mono text-soft">{k.prefix}… <span className="font-sans text-xs text-muted">({k.name})</span></td>
                    <td className="text-muted">{k.lastUsedAt ? formatDate(k.lastUsedAt) : 'Never'}</td>
                    <td><span className={`badge ${k.revokedAt ? 'bg-line text-soft' : 'bg-[#0F3B2C] text-success'}`}>{k.revokedAt ? 'Revoked' : 'Active'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">No customer has created a key yet.</p>
        )}
      </section>
    </>
  );
}
