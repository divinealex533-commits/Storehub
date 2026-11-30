/** ★★★★☆ with an accessible label. */
export default function Stars({ value, count, size = 'sm' }: { value: number; count?: number; size?: 'sm' | 'md' }) {
  const full = Math.round(value);
  return (
    <span className={`inline-flex items-center gap-1 ${size === 'md' ? 'text-base' : 'text-xs'}`} aria-label={`${value.toFixed(1)} out of 5 stars${count !== undefined ? `, ${count} review${count === 1 ? '' : 's'}` : ''}`}>
      <span aria-hidden="true" className="tracking-tight text-warn">{'★'.repeat(full)}<span className="text-line2">{'★'.repeat(5 - full)}</span></span>
      {count !== undefined && <span className="text-muted">({count})</span>}
    </span>
  );
}
