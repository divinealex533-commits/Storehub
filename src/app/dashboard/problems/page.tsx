import { requireSeller } from '@/lib/auth';
import { loadProblems } from '@/lib/problemQueries';
import { getSettings } from '@/lib/settings';
import EmptyState from '@/components/ui/EmptyState';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import ProblemReviewCard from '@/components/ProblemReviewCard';

export const metadata = { title: 'Bad log reports' };
export const dynamic = 'force-dynamic';

export default async function SellerProblems() {
  const { store } = await requireSeller();
  const [s, { open, done, stockOf }] = await Promise.all([getSettings(), loadProblems({ storeId: store.id })]);
  return (
    <>
      <PageTitle title="Bad log reports">Buyers who say a log they bought doesn’t work.</PageTitle>
      <Help
        steps={[
          `Buyers can report a log within ${s.problemWindowHours} hours of buying it.`,
          `You have ${s.sellerReplyHours} hours to answer: Replace gives them a fresh log from the same product; Refund puts the money back in their wallet (taken from your balance).`,
          'If the log works, tell them how to use it. If they still disagree, the site admin decides.',
          'You can’t withdraw while reports are waiting, so answer them quickly.',
        ]}
      />
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Waiting for you ({open.length})</h2>
        {open.length ? (
          open.map((p) => <ProblemReviewCard key={p.id} p={p} mode="seller" stock={stockOf(p.order.listingId)} />)
        ) : (
          <div className="card"><EmptyState icon="✅" title="No reports waiting" text="When a buyer reports a bad log, it shows up here." /></div>
        )}
      </section>
      {done.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-white">Recently closed</h2>
          {done.map((p) => <ProblemReviewCard key={p.id} p={p} mode="seller" stock={0} />)}
        </section>
      )}
    </>
  );
}
