import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { confirmPayment } from '@/lib/payments';

export const dynamic = 'force-dynamic';

/** Flutterwave / Paystack send the payer back here. We check the payment, deliver it, then return them to the site. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ref = sp.get('ref') ?? sp.get('reference') ?? sp.get('tx_ref') ?? '';
  const { status, payment } = await confirmPayment(ref);
  if (!payment) return NextResponse.redirect(new URL('/', req.url));

  let result = status;
  // Flutterwave adds status=cancelled when the payer closes the page.
  if (status === 'pending' && sp.get('status') === 'cancelled') {
    await prisma.payment.updateMany({ where: { id: payment.id, status: 'PENDING' }, data: { status: 'FAILED' } });
    result = 'failed';
  }
  // Only ever send people back to a page on this site
  const back = /^\/(?![\/\\])[^\\\s]*$/.test(payment.returnTo) ? payment.returnTo : '/';
  const url = new URL(back, req.url);
  url.searchParams.set('payment', result);
  return NextResponse.redirect(url);
}
