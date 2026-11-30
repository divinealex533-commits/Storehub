// Edge-safe session helpers (used by middleware and server code).
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'sh_session';

export type Session = { uid: string; role: 'USER' | 'ADMIN' | 'RESELLER'; name: string; sv?: number };

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET is missing or too short (use 32+ characters).');
  return new TextEncoder().encode(s);
}

export async function signSession(session: Session, days: number) {
  return new SignJWT({ ...session })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(secret());
}

export async function verifySession(token?: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    // A half-finished two-step login token is never a session.
    if (typeof payload.uid !== 'string' || payload.purpose !== undefined) return null;
    return {
      uid: payload.uid,
      role: payload.role === 'ADMIN' ? 'ADMIN' : payload.role === 'RESELLER' ? 'RESELLER' : 'USER',
      name: typeof payload.name === 'string' ? payload.name : '',
      sv: typeof payload.sv === 'number' ? payload.sv : 0,
    };
  } catch {
    return null;
  }
}

/** Between "password OK" and "code OK": a short-lived proof that the password step passed. */
export const TWO_FACTOR_COOKIE = 'sh_2fa';

export type PendingTwoFactor = { uid: string; sv: number; remember: boolean; next: string | null };

export async function signTwoFactor(p: PendingTwoFactor) {
  return new SignJWT({ ...p, purpose: '2fa' }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(secret());
}

export async function verifyTwoFactor(token?: string): Promise<PendingTwoFactor | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.purpose !== '2fa' || typeof payload.uid !== 'string') return null;
    return {
      uid: payload.uid,
      sv: typeof payload.sv === 'number' ? payload.sv : 0,
      remember: payload.remember === true,
      next: typeof payload.next === 'string' ? payload.next : null,
    };
  } catch {
    return null;
  }
}
