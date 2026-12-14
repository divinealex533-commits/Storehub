import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDate, timeAgo } from '@/lib/format';
import { whatsappLink } from '@/lib/settings';
import { reviewVerification, setStoreVerified } from '@/app/actions/admin';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Verified sellers' };
export const dynamic = 'force-dynamic';

export default async function VerificationPage() {
  await requireAdmin();
  const [pending, verified, recent] = await Promise.all([
    prisma.verification.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      include: { store: { select: { name: true, slug: true, createdAt: true, _count: { select: { orders: true } } } } },
    }),
    prisma.store.findMany({ where: { verified: true }, orderBy: { verifiedAt: 'desc' }, select: { id: true, name: true, slug: true, verifiedAt: true } }),
    prisma.verification.findMany({ where: { status: { not: 'PENDING' } }, orderBy: { reviewedAt: 'desc' }, take: 15, include: { store: { select: { name: true } } } }),
  ]);

  return (
    <>
      <PageTitle title="Verified sellers ✔">Check sellers’ IDs and give them the ✔ Verified badge. ID photos are deleted as soon as you decide.</PageTitle>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Waiting for you ({pending.length})</h2>
        {pending.map((v) => {
          const wa = whatsappLink(v.phone, `Hello ${v.fullName}, this is the Resellers Marketplace admin about verifying your store ${v.store.name}.`);
          return (
            <article key={v.id} className="card grid gap-4 p-5 md:grid-cols-[220px_1fr]">
              <a href={`/api/proof/verification/${v.id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-line bg-ink">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/proof/verification/${v.id}`} alt={`ID of ${v.fullName}`} className="h-48 w-full object-contain" />
              </a>
              <div className="space-y-2 text-sm">
                <div className="font-display text-lg font-bold text-white">{v.store.name}</div>
                <div className="text-soft"><b className="text-white">{v.fullName}</b> · {v.idType}</div>
                <div className="text-soft">WhatsApp: {v.phone}</div>
                <div className="text-xs text-muted">Store open since {formatDate(v.store.createdAt)} · {v.store._count.orders} orders · asked {timeAgo(v.createdAt)}</div>
                {v.note && <p className="rounded-lg bg-panel2 px-3 py-2 text-soft">“{v.note}”</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link href={`/s/${v.store.slug}`} target="_blank" className="btn btn-ghost btn-sm">Open store</Link>
                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-sm bg-whatsapp text-white">💬 WhatsApp them</a>}
                </div>
                <form action={reviewVerification} className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
                  <input type="hidden" name="id" value={v.id} />
                  <label className="min-w-[200px] flex-1 text-xs text-muted">
                    Note (shown to them if you decline)
                    <input name="adminNote" maxLength={300} className="input mt-1 py-2 text-sm" placeholder="e.g. Photo is blurry, please retake" />
                  </label>
                  <button name="decision" value="approve" className="btn btn-sm bg-[#16A34A] text-white">✔ Approve</button>
                  <button name="decision" value="reject" className="btn btn-sm border border-danger/50 text-danger">Decline</button>
                </form>
              </div>
            </article>
          );
        })}
        {!pending.length && <p className="card p-6 text-center text-sm text-muted">No requests waiting.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Verified stores ({verified.length})</h2>
        <div className="card divide-y divide-line">
          {verified.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-3 p-4">
              <span className="text-success" aria-hidden="true">✔</span>
              <Link href={`/s/${s.slug}`} className="min-w-0 flex-1 truncate font-medium text-white hover:underline">{s.name}</Link>
              <span className="text-xs text-muted">{s.verifiedAt ? formatDate(s.verifiedAt) : ''}</span>
              <form action={setStoreVerified}>
                <input type="hidden" name="storeId" value={s.id} />
                <input type="hidden" name="verified" value="false" />
                <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">Remove badge</SubmitButton>
              </form>
            </div>
          ))}
          {!verified.length && <p className="p-6 text-center text-sm text-muted">No verified stores yet.</p>}
        </div>
      </section>

      {recent.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Recent decisions</h2>
          <div className="card divide-y divide-line text-sm">
            {recent.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-3 p-3">
                <span className={v.status === 'APPROVED' ? 'text-success' : 'text-danger'}>{v.status === 'APPROVED' ? '✔ Approved' : '✕ Declined'}</span>
                <span className="text-white">{v.store.name}</span>
                <span className="text-muted">{v.fullName}</span>
                {v.adminNote && <span className="text-xs text-muted">“{v.adminNote}”</span>}
                <span className="ml-auto text-xs text-muted">{v.reviewedAt ? timeAgo(v.reviewedAt) : ''}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
