'use client';

import { useEffect, useState } from 'react';

/** "Ends in 2h 14m 05s" ticking every second; renders nothing once it has ended. */
export default function Countdown({ to, prefix = 'Ends in', className = '' }: { to: string | Date; prefix?: string; className?: string }) {
  const end = new Date(to).getTime();
  const [left, setLeft] = useState(() => end - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(end - Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  if (left <= 0) return null;
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const sec = Math.floor((left % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className={className} suppressHydrationWarning>
      {prefix} {h > 0 ? `${h}h ` : ''}{pad(m)}m {pad(sec)}s
    </span>
  );
}
