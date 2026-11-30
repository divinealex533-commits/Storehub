import Link from 'next/link';
import type { ReactNode } from 'react';

export default function EmptyState({ icon, title, text, action }: { icon: string; title: string; text?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <span className="emoji flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.05] text-3xl" aria-hidden="true">{icon}</span>
      <h3 className="mt-2 font-semibold text-white">{title}</h3>
      {text && <p className="max-w-sm text-sm text-muted">{text}</p>}
      {action && <Link href={action.href} className="btn btn-primary btn-sm mt-3">{action.label}</Link>}
    </div>
  );
}
