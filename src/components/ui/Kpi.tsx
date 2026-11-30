import type { ReactNode } from 'react';
import Sparkline from './Sparkline';

/** KPI card: label, big value, change vs previous period, optional trend line. */
export default function Kpi({
  label,
  value,
  icon,
  change,
  hint,
  trend,
  color = '#60A5FA',
}: {
  label: string;
  value: ReactNode;
  icon?: string;
  /** percent change vs previous period; undefined = hide */
  change?: number | null;
  hint?: ReactNode;
  trend?: number[];
  color?: string;
}) {
  const up = (change ?? 0) >= 0;
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm text-muted">
            {icon && <span className="emoji flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.06] text-base" aria-hidden="true">{icon}</span>}
            {label}
          </div>
          <div className="mt-2 truncate font-display text-[26px] font-bold leading-tight text-white">{value}</div>
        </div>
        {change !== undefined && change !== null && (
          <span className={`badge shrink-0 ${up ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>
            {up ? '▲' : '▼'} {Math.abs(change).toFixed(change !== 0 && Math.abs(change) < 10 ? 1 : 0)}%
          </span>
        )}
      </div>
      {hint && <div className="mt-1 text-[13px] text-muted">{hint}</div>}
      {trend && trend.length > 1 && <Sparkline values={trend} color={color} className="mt-3 h-10 w-full" />}
    </div>
  );
}

/** % change from previous to current (null when there's nothing to compare). */
export function pctChange(current: number, previous: number) {
  if (!previous) return current ? 100 : null;
  return ((current - previous) / previous) * 100;
}
