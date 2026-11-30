import type { ReactNode } from 'react';

/** "How this page works": a short, plain-English guide that can be folded away. */
export default function Help({ steps, children, open }: { steps?: ReactNode[]; children?: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-2xl border border-accent/30 bg-accent/[0.07] px-5 py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-accent-text">
        <span className="emoji" aria-hidden="true">💡</span> How this page works
        <span className="ml-auto text-xs font-normal text-muted group-open:hidden">Show</span>
        <span className="ml-auto hidden text-xs font-normal text-muted group-open:inline">Hide</span>
      </summary>
      <div className="pb-2 pt-3 text-sm text-soft">
        {steps && (
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
        )}
        {children && <div className={steps ? 'mt-3 text-muted' : ''}>{children}</div>}
      </div>
    </details>
  );
}
