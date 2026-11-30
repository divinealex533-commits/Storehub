import type { NextRequest } from 'next/server';
import { apiOk, ngn, resellerAuth } from '@/lib/resellerApi';

export const dynamic = 'force-dynamic';

/** GET /api/v1/balance — your API wallet. */
export async function GET(req: NextRequest) {
  const auth = await resellerAuth(req);
  if ('error' in auth) return auth.error;
  return apiOk({ balance: ngn(auth.user.balance), currency: 'NGN' });
}
