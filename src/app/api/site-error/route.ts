import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { notifyAdmins } from '@/lib/push';

export const dynamic = 'force-dynamic';

const PUSH_KEY = 'health:lastErrorPush';

/** A visitor's browser hit an error page: keep a short record for the admin's Site checker. */
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ ok: false }, { status: 403 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { message?: string; digest?: string; path?: string; auto?: boolean } | null;
  const clean = (v: unknown, n: number) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
  const message = clean(body?.message, 160) || 'Unknown error';
  const path = clean(body?.path, 100) || '/';
  const digest = clean(body?.digest, 30);
  const detail = `${path} · ${message}${digest ? ` · code ${digest}` : ''}${body?.auto ? ' · fixed itself by reloading' : ''}`.slice(0, 300);

  const since = new Date(Date.now() - 10 * 60_000);
  const [same, today] = await Promise.all([
    prisma.activity.count({ where: { action: 'site.error', detail, createdAt: { gt: since } } }),
    prisma.activity.count({ where: { action: 'site.error', createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
  ]);
  // Don't flood the log: one copy of the same error per 10 minutes, at most 300 a day
  if (!same && today < 300) {
    await prisma.activity.create({ data: { actor: 'system', actorName: 'Site checker', action: 'site.error', detail } });
    // Phone alert for real (not self-fixed) errors, at most once an hour
    if (!body?.auto) {
      const last = await prisma.setting.findUnique({ where: { key: PUSH_KEY } });
      if (!last || Date.now() - Number(last.value) > 3_600_000) {
        await prisma.setting.upsert({ where: { key: PUSH_KEY }, create: { key: PUSH_KEY, value: String(Date.now()) }, update: { value: String(Date.now()) } });
        notifyAdmins({ title: '🩺 A visitor hit an error', body: detail.slice(0, 120), url: '/admin/health', tag: 'site-error' });
      }
    }
  }
  return NextResponse.json({ ok: true });
}
