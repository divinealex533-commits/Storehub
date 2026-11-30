import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate, naira } from '@/lib/format';
import { availableProviders } from '@/lib/payments';
import { openReportsWhere } from '@/lib/reports';
import { getSettings } from '@/lib/settings';
import { payReportFee } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import PayMethods from '@/components/PayMethods';

export const metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

export default async function SellerReports({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const { payment } = await searchParams;
  const { store } = await requireSeller();
  const [s, open, all, providers] = await Promise.all([
    getSettings(),
    prisma.report.count({ where: openReportsWhere(store) }),
    prisma.report.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 50, include: { customer: { select: { name: true } } } }),
    availableProviders(),
  ]);
  const limit = s.reportLimit;

  return (
    <>
      <PageTitle title="Reports">What customers reported about your store.</PageTitle>
      <Help
        steps={[
          'Customers can report your store if something goes wrong (bad logs, no reply…).',
          limit > 0 ? `At ${limit} reports your store is paused until you pay a ₦${s.reportFee.toLocaleString()} fee.` : 'Reports are sent to the admin.',
          'Once the fee is paid your store reopens straight away and the count starts again from zero.',
          'The admin can remove reports that aren’t fair.',
        ]}
      />
      {payment === 'success' && <p className="alert-ok">Fee paid. Your store is open again.</p>}
      {payment === 'failed' && <p className="alert-error">The payment didn’t go through.</p>}

      {store.reportBlocked ? (
        <section className="card border-danger/50 p-6">
          <h2 className="text-lg font-semibold text-danger">Your store is paused</h2>
          <p className="mt-1 text-soft">You reached {limit} reports. Pay the {naira(store.reportFeeDue)} fee to reopen your store now.</p>
          <ActionForm action={payReportFee} submit={`Pay ${naira(store.reportFeeDue)}`} pendingText="Paying…" className="mt-4 max-w-md space-y-4">
            <PayMethods providers={providers} extra={store.balance >= store.reportFeeDue ? { key: 'BALANCE', hint: `balance ${naira(store.balance)}` } : undefined} />
          </ActionForm>
        </section>
      ) : (
        limit > 0 && (
          <section className="card p-6">
            <div className="flex items-center justify-between text-sm">
              <span className="text-soft">Reports counting now</span>
              <span className={`font-semibold ${open >= limit - 2 ? 'text-warn' : 'text-white'}`}>{open} / {limit}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
              <div className={`h-full rounded-full ${open >= limit - 2 ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${Math.min(100, (open / limit) * 100)}%` }} />
            </div>
          </section>
        )
      )}

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">All reports</h2>
        {all.length ? (
          <ul className="divide-y divide-line">
            {all.map((r) => (
              <li key={r.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">{r.reason}</span>
                  <span className="text-muted">· {r.customer.name} · {formatDate(r.createdAt)}</span>
                  {r.dismissed && <span className="badge bg-line text-soft">Removed by admin</span>}
                  {!r.dismissed && store.reportsClearedAt && r.createdAt <= store.reportsClearedAt && <span className="badge bg-line text-soft">Settled</span>}
                </div>
                {r.details && <p className="mt-1 text-soft">{r.details}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No reports. Keep it up!</p>
        )}
      </section>
    </>
  );
}
