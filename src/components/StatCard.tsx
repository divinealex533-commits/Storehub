import type { ReactNode } from 'react';

export default function StatCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'warn' | 'success' | 'danger' }) {
  const color = tone === 'warn' ? 'text-warn' : tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : 'text-white';
  return (
    <div className="card p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 font-display text-2xl font-bold ${color}`}>{value}</div>
      {hint && <div className="mt-1 text-[13px] text-muted">{hint}</div>}
    </div>
  );
}
