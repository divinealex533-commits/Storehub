import Link from 'next/link';
import type { ReactNode } from 'react';
import Logo from '@/components/Logo';
import { getSettings } from '@/lib/settings';

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const s = await getSettings();
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div aria-hidden="true" className="auth-glow absolute inset-0" />
      <div aria-hidden="true" className="auth-grid absolute inset-0" />
      <div className="relative w-full max-w-md">
        <Link href="/" className="mb-8 flex justify-center"><Logo name={s.name} tagline className="h-20 w-auto sm:h-24" /></Link>
        <div className="card p-6 sm:p-8">{children}</div>
      </div>
    </div>
  );
}
