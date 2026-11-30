import { requireAdmin } from '@/lib/auth';
import { loadProblems } from '@/lib/problemQueries';
import EmptyState from '@/components/ui/EmptyState';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import ProblemReviewCard from '@/components/ProblemReviewCard';

export const metadata = { title: 'Bad log reports' };
export const dynamic = 'force-dynamic';

export default async function AdminProblems() {
  await requireAdmin();
  const { open, done, stockOf } = await loadProblems({}, true);
  const escalated = open.filter((p) => p.status === 'ESCALATED').length;
  return (
    <>
      <PageTitle title="Bad log reports">Disputes between buyers and sellers. {escalated ? `${escalated} waiting for your decision.` : ''}</PageTitle>
      <Help
        steps={[
          '“Admin is reviewing” means the buyer asked you to decide. Those are at the top.',
          'Replace gives the buyer a fresh log from the seller’s stock. Refund puts the money in the buyer’s wallet, taken from the seller’s balance (your commission is returned too).',
          '“Seller is right” closes the report with nothing given back.',
          'Sellers can’t withdraw while they have reports waiting.',
        ]}
      />
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Open ({open.length})</h2>
        {open.length ? (
          open.map((p) => <ProblemReviewCard key={p.id} p={p} mode="admin" stock={stockOf(p.order.listingId)} />)
        ) : (
          <div className="card"><EmptyState icon="✅" title="Nothing open" text="Bad log reports from buyers show up here." /></div>
        )}
      </section>
      {done.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-white">Recently closed</h2>
          {done.map((p) => <ProblemReviewCard key={p.id} p={p} mode="admin" stock={0} />)}
        </section>
      )}
    </>
  );
}
