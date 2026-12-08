import { NextResponse, type NextRequest } from 'next/server';
import { getCustomer } from '@/lib/customerAuth';
import { sendTestPush } from '@/lib/push';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { storeId?: string } | null;
  const c = await getCustomer(body?.storeId ?? '');
  if (!c) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  return NextResponse.json(await sendTestPush({ customerId: c.id }));
}
