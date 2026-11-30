import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { isLive } from '@/lib/plans';
import { rateLimit } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

/** Who may chat: the admin, and sellers whose store is active. */
async function chatter() {
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({ where: { id: session.uid }, include: { store: true } });
  if (!user || user.banned || (session.sv ?? 0) !== user.sessionVersion) return null;
  if (user.role === 'ADMIN') return user;
  return user.store && isLive(user.store) ? user : null;
}

/** "general" or "dm:<a>:<b>" with ids sorted; a DM can only be read by its two people (and the admin). */
function canUse(room: string, user: { id: string; role: string }) {
  if (room === 'general') return true;
  const m = /^dm:([a-z0-9]+):([a-z0-9]+)$/.exec(room);
  if (!m || m[1]! >= m[2]!) return false;
  return user.role === 'ADMIN' || m[1] === user.id || m[2] === user.id;
}

export async function GET(req: NextRequest) {
  const user = await chatter();
  if (!user) return NextResponse.json({ error: 'Your store must be active to use the sellers chat.' }, { status: 403 });
  const sp = req.nextUrl.searchParams;

  // People you can message, and your private conversations
  if (sp.get('contacts')) {
    const sellers = await prisma.user.findMany({
      where: { id: { not: user.id }, banned: false, OR: [{ role: 'ADMIN' }, { store: { activeUntil: { gt: new Date() }, suspended: false } }] },
      select: { id: true, name: true, role: true, store: { select: { name: true } } },
      orderBy: { name: 'asc' },
      take: 500,
    });
    return NextResponse.json({
      me: user.id,
      contacts: sellers.map((s) => ({ id: s.id, name: s.role === 'ADMIN' ? 'Admin (support)' : s.name, store: s.store?.name ?? '' })),
    });
  }

  const room = sp.get('room') ?? 'general';
  if (!canUse(room, user)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const after = sp.get('after');
  const messages = await prisma.chatMessage.findMany({
    where: { room, deletedAt: null, ...(after ? { createdAt: { gt: new Date(after) } } : {}) },
    orderBy: { createdAt: after ? 'asc' : 'desc' },
    take: after ? 100 : 60,
    include: { sender: { select: { id: true, name: true, role: true, store: { select: { name: true, plan: true } } } } },
  });
  const list = after ? messages : messages.reverse();
  return NextResponse.json({
    me: user.id,
    messages: list.map((m) => ({
      id: m.id,
      body: m.body,
      at: m.createdAt.toISOString(),
      senderId: m.sender.id,
      name: m.sender.role === 'ADMIN' ? 'Admin' : m.sender.name,
      store: m.sender.store?.name ?? '',
      admin: m.sender.role === 'ADMIN',
      pro: m.sender.store?.plan === 'PRO',
    })),
  });
}

export async function POST(req: NextRequest) {
  const user = await chatter();
  if (!user) return NextResponse.json({ error: 'Your store must be active to use the sellers chat.' }, { status: 403 });
  if (!rateLimit(`chat:${user.id}`, 20, 60 * 1000)) return NextResponse.json({ error: 'Slow down a little.' }, { status: 429 });
  const data = (await req.json().catch(() => null)) as { room?: string; body?: string } | null;
  const room = data?.room ?? 'general';
  const body = String(data?.body ?? '').trim().slice(0, 1000);
  if (!body) return NextResponse.json({ error: 'Type a message.' }, { status: 400 });
  if (!canUse(room, user)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  await prisma.chatMessage.create({ data: { room, senderId: user.id, body } });
  return NextResponse.json({ ok: true });
}
