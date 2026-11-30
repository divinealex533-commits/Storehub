'use client';

import { useEffect, useState } from 'react';

/** "29:41" counting down to `until`; shows a progress ring. Reloads the page when time is up. */
export default function Countdown({ until, totalMs }: { until: string; totalMs: number }) {
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, end - Date.now());
      setLeft(l);
      if (l === 0) {
        clearInterval(t);
        setTimeout(() => location.reload(), 1500);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [end]);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const pct = Math.min(1, left / totalMs);
  const r = 18;
  const c = 2 * Math.PI * r;
  const urgent = left < 5 * 60000;
  return (
    <div className="flex items-center gap-3" role="timer" aria-label={`${m} minutes ${s} seconds left`}>
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgb(var(--c-line))" strokeWidth="4" />
        <circle cx="22" cy="22" r={r} fill="none" stroke={urgent ? '#F59E0B' : '#22C55E'} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 22 22)" />
      </svg>
      <div>
        <div className={`font-mono text-xl font-bold ${urgent ? 'text-warn' : 'text-white'}`}>{String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}</div>
        <div className="text-xs text-muted">your logs are held</div>
      </div>
    </div>
  );
}
