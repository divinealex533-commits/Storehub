import { NextResponse, type NextRequest } from 'next/server';
import { apiAuth, toNaira } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await apiAuth(req);
  if ('error' in auth) return auth.error;
  return NextResponse.json({ balance: toNaira(auth.customer.balance), currency: 'NGN' });
}
