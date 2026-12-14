import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { createAnnouncement, deleteAnnouncement, endAnnouncement } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Announcements' };
export const dynamic = 'force-dynamic';

const AUD = { ALL: '🌍 Everyone', BUYERS: '🛍️ Buyers', SELLERS: '🏪 Sellers' } as const;
const TONES = [
  ['info', '💜 News', 'bg-gradient-to-r from-[#4F46E5] to-[#7C3AED]'],
  ['promo', '🔥 Promo', 'bg-gradient-to-r from-[#F97316] to-[#DB2777]'],
  ['success', '✅ Good news', 'bg-gradient-to-r from-[#15803D] to-[#059669]'],
  ['warning', '⚠️ Important', 'bg-gradient-to-r from-[#B45309] to-[#DC2626]'],
] as const;

export default async function AnnouncementsAdmin() {
  await requireAdmin();
  const now = new Date();
  const list = await prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 60 });
  const pushReady = await prisma.pushSubscription.groupBy({ by: ['customerId'], _count: true }).then((g) => ({
    buyers: g.filter((x) => x.customerId).reduce((a, x) => a + x._count, 0),
    others: g.filter((x) => !x.customerId).reduce((a, x) => a + x._count, 0),
  }));

  return (
    <>
      <PageTitle title="Announcements 📢">Post news, promos and important notices. They show as a bar across the site and on the public news page.</PageTitle>

      <section className="card space-y-4 p-6">
        <h2 className="font-display text-lg font-bold text-white">New announcement</h2>
        <ActionForm action={createAnnouncement} submit="Post announcement" pendingText="Posting…" className="space-y-4" resetOnOk>
          <div><label htmlFor="title" className="label">Title</label><input id="title" name="title" required maxLength={120} className="input" placeholder="e.g. 🔥 Weekend sale: 20% off Instagram accounts" /></div>
          <div><label htmlFor="body" className="label">Message (optional)</label><textarea id="body" name="body" rows={4} maxLength={2000} className="input" placeholder="More details…" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset>
              <legend className="label">Who sees it</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(AUD) as (keyof typeof AUD)[]).map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 rounded-xl border border-line2 px-3 py-2 text-sm text-soft has-[:checked]:border-accent has-[:checked]:bg-accent/15 has-[:checked]:text-white">
                    <input type="radio" name="audience" value={k} defaultChecked={k === 'ALL'} className="sr-only" />{AUD[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label">Colour</legend>
              <div className="flex flex-wrap gap-2">
                {TONES.map(([k, label, cls]) => (
                  <label key={k} className="cursor-pointer">
                    <input type="radio" name="tone" value={k} defaultChecked={k === 'info'} className="peer sr-only" />
                    <span className={`block rounded-xl px-3 py-2 text-sm font-semibold text-white opacity-60 ring-2 ring-transparent peer-checked:opacity-100 peer-checked:ring-white ${cls}`}>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><label htmlFor="linkUrl" className="label">Button link (optional)</label><input id="linkUrl" name="linkUrl" className="input" placeholder="/marketplace or https://…" /></div>
            <div><label htmlFor="linkText" className="label">Button text</label><input id="linkText" name="linkText" maxLength={40} className="input" placeholder="Shop now" /></div>
            <div>
              <label htmlFor="days" className="label">Show for</label>
              <select id="days" name="days" defaultValue="7" className="input">
                <option value="1">1 day</option><option value="3">3 days</option><option value="7">1 week</option><option value="14">2 weeks</option><option value="30">1 month</option><option value="0">Until I end it</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" name="pinned" defaultChecked className="h-4 w-4 accent-accent" /> Show as a bar at the top of the site (otherwise only on the news page)</label>
            <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" name="push" className="h-4 w-4 accent-accent" /> Also send a phone notification <span className="text-muted">({pushReady.buyers} buyer and {pushReady.others} seller/admin phones have notifications on)</span></label>
          </div>
        </ActionForm>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Posted</h2>
        {list.map((a) => {
          const live = a.startsAt <= now && (!a.endsAt || a.endsAt > now);
          const tone = TONES.find(([k]) => k === a.tone) ?? TONES[0];
          return (
            <article key={a.id} className="card overflow-hidden">
              <div className={`h-1.5 ${tone[2]}`} />
              <div className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">{a.title}</span>
                  <span className={`badge ${live ? 'bg-[#0F3B2C] text-success' : 'bg-line text-muted'}`}>{live ? 'Live' : 'Ended'}</span>
                  <span className="badge bg-line text-soft">{AUD[a.audience]}</span>
                  {a.pinned && <span className="badge bg-line text-soft">📌 Bar</span>}
                  {a.pushSent && <span className="badge bg-line text-soft">🔔 Sent</span>}
                </div>
                {a.body && <p className="whitespace-pre-wrap text-sm text-soft">{a.body}</p>}
                <p className="text-xs text-muted">Posted {formatDate(a.createdAt)}{a.endsAt ? ` · ${live ? 'ends' : 'ended'} ${formatDate(a.endsAt)}` : ' · no end date'}{a.linkUrl ? ` · button → ${a.linkUrl}` : ''}</p>
                <div className="flex flex-wrap gap-2">
                  {live && (
                    <form action={endAnnouncement}>
                      <input type="hidden" name="id" value={a.id} />
                      <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">End now</SubmitButton>
                    </form>
                  )}
                  <form action={deleteAnnouncement}>
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton className="btn btn-ghost btn-sm text-danger" pendingText="…">Delete</SubmitButton>
                  </form>
                </div>
              </div>
            </article>
          );
        })}
        {!list.length && <p className="card p-8 text-center text-muted">No announcements yet.</p>}
      </section>
    </>
  );
}
