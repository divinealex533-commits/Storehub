import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { sendTestPush } from '@/lib/push';

export const dynamic = 'force-dynamic';

/** "Send test": a notification to every phone of the logged-in user. */
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const s = await getSession();
  const u = s ? await prisma.user.findUnique({ where: { id: s.uid }, select: { id: true, banned: true, sessionVersion: true } }) : null;
  if (!u || u.banned || (s!.sv ?? 0) !== u.sessionVersion) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const { sent, codes } = await sendTestPush({ userId: u.id });
  return NextResponse.json({ sent, codes });
}
