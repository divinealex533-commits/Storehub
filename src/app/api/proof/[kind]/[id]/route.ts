import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth';

const notFound = () => new NextResponse('Not found', { status: 404 });

/** Plan payment receipts and verification ID photos: only the admin and the seller themselves can see them. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const session = await getSession();
  if (!session) return notFound();
  const { kind, id } = await params;
  const admin = session.role === 'ADMIN';
  const ownStore = admin ? null : await prisma.store.findUnique({ where: { ownerId: session.uid }, select: { id: true } });

  let row: { storeId: string; proof: Uint8Array | null; proofType: string | null } | null = null;
  if (kind === 'subscription') row = await prisma.subscription.findUnique({ where: { id }, select: { storeId: true, proof: true, proofType: true } });
  if (kind === 'verification') {
    const v = await prisma.verification.findUnique({ where: { id }, select: { storeId: true, idPhoto: true, idPhotoType: true } });
    row = v ? { storeId: v.storeId, proof: v.idPhoto, proofType: v.idPhotoType } : null;
  }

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
