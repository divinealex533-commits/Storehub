import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { features } from '@/lib/plans';
import { toggleReview } from '@/app/actions/seller';
import Help from '@/components/Help';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import Stars from '@/components/Stars';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Reviews' };
export const dynamic = 'force-dynamic';

export default async function ReviewsPage() {
  const { store } = await requireSeller();
  if (!features(store).live) return <><PageTitle title="Reviews" /><Locked live={false} /></>;
  const [reviews, avg] = await Promise.all([
    prisma.review.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { customer: { select: { name: true } }, listing: { select: { title: true } } } }),
    prisma.review.aggregate({ where: { storeId: store.id, hidden: false }, _avg: { rating: true }, _count: true }),
  ]);
  return (
    <>
      <PageTitle title="Reviews">
        {avg._count ? <>Your store’s rating: <Stars value={avg._avg.rating ?? 0} count={avg._count} size="md" /></> : 'What customers say about your products.'}
      </PageTitle>
      <Help steps={['Only customers who bought a product can review it.', 'Reviews show on the product page and help new customers trust you.', 'You can hide a review that’s rude or spam.']} />
      <section className="card p-6">
        {reviews.length ? (
          <ul className="divide-y divide-line">
            {reviews.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><Stars value={r.rating} /> <b className="text-white">{r.customer.name}</b> <span className="text-muted">on {r.listing.title} · {formatDate(r.createdAt)}</span></div>
                  {r.comment && <p className="mt-1 text-soft">{r.comment}</p>}
                </div>
                <form action={toggleReview}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="hidden" value={String(!r.hidden)} />
                  <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">{r.hidden ? 'Show' : 'Hide'}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No reviews yet. Customers can rate products from their account after buying.</p>
        )}
      </section>
    </>
  );
}
