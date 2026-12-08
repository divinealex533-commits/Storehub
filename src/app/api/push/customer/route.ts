import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { vapidKeys } from '@/lib/push';

export const dynamic = 'force-dynamic';

/** Our own pages only (custom store domains post to themselves, so origin = host there too). */
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return !!origin && !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

function knownPushService(endpoint: string) {
  try {
    const u = new URL(endpoint);
    const h = u.hostname;
    return u.protocol === 'https:' && (h === 'fcm.googleapis.com' || h.endsWith('.push.services.mozilla.com') || h.endsWith('.notify.windows.com') || h === 'web.push.apple.com' || h.endsWith('.push.apple.com'));
  } catch {
    return false;
  }
}

/** The store page address this customer is using, checked against the store (stops links to other sites). */
async function homeFor(req: NextRequest, storeId: string, base: string) {
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { slug: true, customDomain: true } });
  if (!store) return null;
  const origin = new URL(req.headers.get('origin')!).origin;
  if (base === '' && store.customDomain && new URL(origin).hostname.replace(/^www\./, '') === store.customDomain) return origin;
  if (base === `/s/${store.slug}`) return `${origin}${base}`;
  return null;
}

export async function GET(req: NextRequest) {
  const storeId = req.nextUrl.searchParams.get('storeId') ?? '';
  if (!(await getCustomer(storeId))) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const { publicKey } = await vapidKeys();
  return NextResponse.json({ publicKey });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { storeId?: string; base?: string; endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  const c = await getCustomer(body?.storeId ?? '');
  if (!c) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const endpoint = body?.endpoint ?? '';
  const p256dh = body?.keys?.p256dh ?? '';
  const auth = body?.keys?.auth ?? '';
  if (!knownPushService(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: 'Bad subscription.' }, { status: 400 });
  }
  const home = await homeFor(req, c.storeId, body?.base ?? '');
  if (!home) return NextResponse.json({ error: 'Bad store address.' }, { status: 400 });
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { endpoint, p256dh, auth, customerId: c.id, home },
    update: { p256dh, auth, customerId: c.id, userId: null, home },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { storeId?: string; endpoint?: string } | null;
  const c = await getCustomer(body?.storeId ?? '');
  if (!c) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  if (body?.endpoint) await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, customerId: c.id } });
  return NextResponse.json({ ok: true });
}
