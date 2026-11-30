/** Simple bar chart (no library). Hover a bar to see its value. */
export default function BarChart({
  data,
  format = (v) => v.toLocaleString(),
  color,
  height = 160,
  label,
}: {
  data: { label: string; value: number }[];
  format?: (v: number) => string;
  color?: string;
  height?: number;
  label: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((a, d) => a + d.value, 0);
  const every = Math.ceil(data.length / 10);
  return (
    <figure>
      <div className="flex items-end gap-1" style={{ height }} role="img" aria-label={`${label}: ${format(total)} in total`}>
        {data.map((d) => (
          <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end">
            <span className="pointer-events-none absolute -top-8 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-panel2 px-2 py-1 text-xs text-white shadow-lg group-hover:block">
              {d.label}: {format(d.value)}
            </span>
            <div
              className="w-full rounded-t bg-accent transition-opacity group-hover:opacity-80"
              style={{ height: `${d.value ? Math.max(3, (d.value / max) * 100) : 1.5}%`, ...(color ? { background: color } : {}), opacity: d.value ? 1 : 0.35 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1 text-[10px] text-muted">
        {data.map((d, i) => <span key={d.label} className="flex-1 truncate text-center">{i % every === 0 ? d.label : ''}</span>)}
      </div>
    </figure>
  );
}
