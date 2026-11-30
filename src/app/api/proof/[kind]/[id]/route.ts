import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth';

const notFound = () => new NextResponse('Not found', { status: 404 });

/**
 * Payment receipts. subscription / commission: the admin and the seller who paid.
 * checkout / deposit: the admin and the seller whose store received it. Nobody else.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const session = await getSession();
  if (!session) return notFound();
  const { kind, id } = await params;
  const admin = session.role === 'ADMIN';
  const ownStore = admin ? null : await prisma.store.findUnique({ where: { ownerId: session.uid }, select: { id: true } });

  let row: { storeId: string; proof: Uint8Array | null; proofType: string | null } | null = null;
  if (kind === 'subscription') row = await prisma.subscription.findUnique({ where: { id }, select: { storeId: true, proof: true, proofType: true } });
  else if (kind === 'checkout') row = await prisma.checkout.findUnique({ where: { id }, select: { storeId: true, proof: true, proofType: true } });
  else if (kind === 'commission') row = await prisma.commissionPayment.findUnique({ where: { id }, select: { storeId: true, proof: true, proofType: true } });
  else if (kind === 'deposit') row = await prisma.deposit.findUnique({ where: { id }, select: { storeId: true, proof: true, proofType: true } });

  if (!row?.proof || !row.proofType) return notFound();
  if (!admin && row.storeId !== ownStore?.id) return notFound();

  return new NextResponse(new Uint8Array(row.proof), {
    headers: {
      'Content-Type': row.proofType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
