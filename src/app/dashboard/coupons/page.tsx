import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { features } from '@/lib/plans';
import { createCoupon, deleteCoupon, toggleCoupon } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Coupons' };
export const dynamic = 'force-dynamic';

export default async function CouponsPage() {
  const { store } = await requireSeller();
  const f = features(store);
  if (!f.coupons) return <><PageTitle title="Coupons" /><Locked live={f.live} need="Yearly" /></>;
  const coupons = await prisma.coupon.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' } });

  return (
    <>
      <PageTitle title="Coupons">Discount codes customers type when buying.</PageTitle>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">New coupon</h2>
        <ActionForm action={createCoupon} submit="Create coupon" resetOnOk>
          <div className="grid gap-4 sm:grid-cols-4">
            <div><label htmlFor="code" className="label">Code</label><input id="code" name="code" required placeholder="SAVE10" className="input uppercase" /></div>
            <div><label htmlFor="percent" className="label">Discount %</label><input id="percent" name="percent" type="number" min={1} max={90} required placeholder="10" className="input" /></div>
            <div><label htmlFor="maxUses" className="label">Max uses (0 = no limit)</label><input id="maxUses" name="maxUses" type="number" min={0} defaultValue={0} className="input" /></div>
            <div><label htmlFor="expiresAt" className="label">Ends on (optional)</label><input id="expiresAt" name="expiresAt" type="date" className="input" /></div>
          </div>
        </ActionForm>
      </section>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Your coupons</h2>
        {coupons.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Code</th><th>Discount</th><th>Used</th><th>Ends</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {coupons.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono font-semibold text-white">{c.code}</td>
                    <td>{c.percent}%</td>
                    <td>{c.uses}{c.maxUses ? ` / ${c.maxUses}` : ''}</td>
                    <td className="text-muted">{c.expiresAt ? formatDate(c.expiresAt) : 'Never'}</td>
                    <td>
                      <form action={toggleCoupon}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="active" value={String(!c.active)} />
                        <SubmitButton className={`badge cursor-pointer ${c.active ? 'bg-[#0F3B2C] text-success' : 'bg-line text-soft'}`} pendingText="…">{c.active ? 'On' : 'Off'}</SubmitButton>
                      </form>
                    </td>
                    <td>
                      <form action={deleteCoupon}>
                        <input type="hidden" name="id" value={c.id} />
                        <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Delete</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">No coupons yet.</p>
        )}
      </section>
    </>
  );
}
