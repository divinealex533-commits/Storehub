import { unstable_cache } from 'next/cache';
import { prisma } from './db';

export type Audience = 'ALL' | 'BUYERS' | 'SELLERS';
export type AnnouncementView = { id: string; title: string; body: string; tone: string; linkUrl: string; linkText: string; pinned: boolean; startsAt: string; audience: Audience };

const loadLive = unstable_cache(
  async () => {
    const now = new Date();
    const rows = await prisma.announcement.findMany({
      where: { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      orderBy: [{ pinned: 'desc' }, { startsAt: 'desc' }],
      take: 30,
    });
    return rows.map((a) => ({ id: a.id, title: a.title, body: a.body, tone: a.tone, linkUrl: a.linkUrl, linkText: a.linkText, pinned: a.pinned, startsAt: a.startsAt.toISOString(), audience: a.audience as Audience }));
  },
  ['announcements-live'],
  { tags: ['announcements'], revalidate: 60 },
);

/** Live announcements for these readers (ALL ones are always included). */
export async function liveAnnouncements(...who: Audience[]): Promise<AnnouncementView[]> {
  try {
    const all = await loadLive();
    return all.filter((a) => a.audience === 'ALL' || who.includes(a.audience));
  } catch {
    return [];
  }
}
