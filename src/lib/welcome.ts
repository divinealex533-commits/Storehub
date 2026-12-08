import { cookies } from 'next/headers';

/** Shown once by <WelcomePopup/> after the next page load. Not secret: just names for a greeting. */
export type Welcome = {
  kind: 'seller-signup' | 'customer-signup' | 'reseller-signup' | 'login';
  name: string;
  /** Store name for sellers and store customers */
  place?: string;
};

export const WELCOME_COOKIE = 'sh_welcome';

export async function setWelcome(w: Welcome) {
  const value = JSON.stringify({ ...w, name: w.name.split(' ')[0]!.slice(0, 40), place: w.place?.slice(0, 60) });
  (await cookies()).set(WELCOME_COOKIE, encodeURIComponent(value), { path: '/', maxAge: 120, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
}
