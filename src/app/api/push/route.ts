import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { vapidKeys } from '@/lib/push';

export const dynamic = 'force-dynamic';

/** Only our own pages may change notification settings (blocks other sites posting here). */
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return !!origin && !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Real browser push services only (Chrome/Android, Firefox, Edge, Safari/iPhone). */
function knownPushService(endpoint: string) {
  try {
    const u = new URL(endpoint);
    const h = u.hostname;
    return u.protocol === 'https:' && (h === 'fcm.googleapis.com' || h.endsWith('.push.services.mozilla.com') || h.endsWith('.notify.windows.com') || h === 'web.push.apple.com' || h.endsWith('.push.apple.com'));
  } catch {
    return false;
  }
}

async function user() {
  const s = await getSession();
  if (!s) return null;
  const u = await prisma.user.findUnique({ where: { id: s.uid }, select: { id: true, banned: true, sessionVersion: true } });
  return u && !u.banned && (s.sv ?? 0) === u.sessionVersion ? u : null;
}

/** The public key the browser needs to subscribe. */
export async function GET() {
  if (!(await user())) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const { publicKey } = await vapidKeys();
  return NextResponse.json({ publicKey });
}

/** Save this phone/browser for notifications. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const u = await user();
  if (!u) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  const endpoint = body?.endpoint ?? '';
  const p256dh = body?.keys?.p256dh ?? '';
  const auth = body?.keys?.auth ?? '';
  if (!knownPushService(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: 'Bad subscription.' }, { status: 400 });
  }
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, p256dh, auth, userId: u.id }, update: { p256dh, auth, userId: u.id, customerId: null, home: '' } });
  return NextResponse.json({ ok: true });
}

/** Stop notifications on this phone/browser. */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const u = await user();
  if (!u) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (body?.endpoint) await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, userId: u.id } });
  return NextResponse.json({ ok: true });
}
