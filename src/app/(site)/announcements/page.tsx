import { getSession } from '@/lib/auth';
import { liveAnnouncements, type Audience } from '@/lib/announcements';

export const metadata = { title: 'News & announcements', description: 'Latest news, promos and updates from Resellers Marketplace.' };
export const dynamic = 'force-dynamic';

const TONE: Record<string, string> = {
  info: 'from-[#4F46E5] to-[#7C3AED]',
  success: 'from-[#15803D] to-[#059669]',
  warning: 'from-[#B45309] to-[#DC2626]',
  promo: 'from-[#F97316] to-[#DB2777]',
};

export default async function AnnouncementsPage() {
  const session = await getSession();
  const who: Audience[] = session?.role === 'USER' || session?.role === 'ADMIN' ? ['BUYERS', 'SELLERS'] : ['BUYERS'];
  const items = await liveAnnouncements(...who);
  return (
    <div className="container-x max-w-3xl space-y-6 py-10">
      <div>
        <p className="eyebrow">📢 News</p>
        <h1 className="h-section mt-2">Announcements</h1>
        <p className="mt-1 text-soft">Promos, new features and important updates.</p>
      </div>
      {items.map((a) => (
        <article key={a.id} className="card overflow-hidden">
          <div className={`h-2 bg-gradient-to-r ${TONE[a.tone] ?? TONE.info}`} />
          <div className="space-y-2 p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{new Date(a.startsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
              {a.audience === 'SELLERS' && <span className="badge bg-line text-soft">For sellers</span>}
            </div>
            <h2 className="font-display text-xl font-bold text-white">{a.title}</h2>
            {a.body && <p className="whitespace-pre-wrap text-soft">{a.body}</p>}
            {a.linkUrl && <a href={a.linkUrl} className="btn btn-primary btn-sm mt-2">{a.linkText || 'Learn more'} →</a>}
          </div>
        </article>
      ))}
      {!items.length && <p className="card p-10 text-center text-muted">No announcements right now. Check back soon.</p>}
    </div>
  );
}
