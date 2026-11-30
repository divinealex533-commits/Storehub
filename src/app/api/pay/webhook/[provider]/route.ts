import { NextResponse, type NextRequest } from 'next/server';
import { confirmPayment, flutterwaveHashOk, paystackSignatureOk } from '@/lib/payments';

export const dynamic = 'force-dynamic';

/**
 * Payment webhooks, so payments are delivered even if the payer closes the page before coming back.
 * Paystack: set the webhook URL to  <site>/api/pay/webhook/paystack
 * Flutterwave: set it to  <site>/api/pay/webhook/flutterwave  and the secret hash to FLW_SECRET_HASH.
 * Every event is re-checked with the gateway's API before anything is delivered.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const raw = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (provider === 'paystack') {
    if (!paystackSignatureOk(raw, req.headers.get('x-paystack-signature'))) return NextResponse.json({ ok: false }, { status: 401 });
    const data = body.data as { reference?: string } | undefined;
    if (body.event === 'charge.success' && data?.reference) await confirmPayment(data.reference);
    return NextResponse.json({ ok: true });
  }

  if (provider === 'flutterwave') {
    if (!flutterwaveHashOk(req.headers.get('verif-hash'))) return NextResponse.json({ ok: false }, { status: 401 });
    const data = body.data as { tx_ref?: string } | undefined;
    const ref = data?.tx_ref ?? (body.txRef as string | undefined);
    if (ref) await confirmPayment(ref);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false }, { status: 404 });
}
