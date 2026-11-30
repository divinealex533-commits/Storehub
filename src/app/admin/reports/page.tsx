import { prisma } from '@/lib/db';
import { formatDate, naira } from '@/lib/format';
import { openReportsWhere } from '@/lib/reports';
import { getSettings, whatsappLink } from '@/lib/settings';
import { dismissReport, waiveReportFee } from '@/app/actions/admin';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

export default async function AdminReports() {
  const [s, blocked, reports] = await Promise.all([
    getSettings(),
    prisma.store.findMany({ where: { reportBlocked: true }, include: { owner: { select: { name: true, phone: true } } } }),
    prisma.report.findMany({ orderBy: { createdAt: 'desc' }, take: 150, include: { customer: { select: { name: true, email: true } }, store: { select: { id: true, name: true, reportsClearedAt: true } } } }),
  ]);
  const storeIds = [...new Set(reports.map((r) => r.store.id))];
  const counts = await Promise.all(storeIds.map(async (id) => {
    const st = reports.find((r) => r.store.id === id)!.store;
    return [id, await prisma.report.count({ where: openReportsWhere(st) })] as const;
  }));
  const countOf = (id: string) => counts.find((c) => c[0] === id)?.[1] ?? 0;

  return (
    <>
      <PageTitle title="Reports">Customers reporting stores. At {s.reportLimit} reports a store is paused until it pays ₦{s.reportFee.toLocaleString()} (change both in Settings).</PageTitle>
      <Help steps={['Read each report. If it isn’t fair, click “Remove”: it stops counting.', 'A paused store reopens as soon as the seller pays the fee online or from their balance.', 'You can also waive the fee to reopen a store yourself.']} />

      {blocked.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-danger">Paused stores</h2>
          <ul className="divide-y divide-line">
            {blocked.map((b) => {
              const wa = whatsappLink(b.owner.phone, `Hello ${b.owner.name}, ${b.name} was paused after ${s.reportLimit} customer reports. Pay the ${naira(b.reportFeeDue)} fee in Dashboard → Reports to reopen it.`);
              return (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div><div className="font-semibold text-white">{b.name}</div><div className="text-sm text-muted">{b.owner.name} · fee {naira(b.reportFeeDue)}</div></div>
                  <div className="flex gap-2">
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">Remind</a>}
                    <form action={waiveReportFee}>
                      <input type="hidden" name="id" value={b.id} />
                      <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">Waive fee & reopen</SubmitButton>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Latest reports</h2>
        {reports.length ? (
          <ul className="divide-y divide-line">
            {reports.map((r) => (
              <li key={r.id} className={`flex flex-wrap items-start justify-between gap-3 py-3 text-sm ${r.dismissed ? 'opacity-60' : ''}`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-white">{r.store.name}</b>
                    <span className="badge bg-[#3A1520] text-danger">{r.reason}</span>
                    <span className="text-muted">{countOf(r.store.id)}/{s.reportLimit} counting</span>
                  </div>
                  <div className="text-muted">by {r.customer.name} ({r.customer.email}) · {formatDate(r.createdAt)}</div>
                  {r.details && <p className="mt-1 text-soft">{r.details}</p>}
                </div>
                <form action={dismissReport}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="dismissed" value={String(!r.dismissed)} />
                  <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">{r.dismissed ? 'Restore' : 'Remove'}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No reports yet.</p>
        )}
      </section>
    </>
  );
}
