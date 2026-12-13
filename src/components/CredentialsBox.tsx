'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';

/** One delivered login. `line` is what gets copied (e.g. "login:password"); `extra` is shown under it. */
export type CredentialLine = { line: string; extra?: string; label?: string };

function CopyText({ value, children = 'COPY', className = '' }: { value: string; children?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {}
      }}
      className={`shrink-0 font-mono text-xs font-semibold tracking-[0.2em] transition ${done ? 'text-[#4ADE80]' : 'text-[#A5B4FC] hover:text-white'} ${className}`}
    >
      {done ? 'COPIED' : children}
    </button>
  );
}

/**
 * "Account credentials" panel: dark box, green monospace logins, COPY ALL, COPY per line,
 * a safety note and a Download .txt button.
 */
export default function CredentialsBox({ lines, filename = 'credentials', title = 'Account credentials', download = true }: { lines: CredentialLine[]; filename?: string; title?: string; download?: boolean }) {
  const all = lines.map((l) => (l.extra ? `${l.line}\n${l.extra}` : l.line)).join('\n\n');
  const save = () => {
    const blob = new Blob([`${all}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/[^\w.-]+/g, '-').slice(0, 60) || 'credentials'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-3">
      <section className="rounded-3xl border border-white/5 bg-[#0B0B12] p-5 shadow-[0_20px_50px_-25px_rgba(0,0,0,0.9)] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{title}</h2>
          {lines.length > 0 && <CopyText value={all}>COPY ALL</CopyText>}
        </div>
        <div className="mt-4 space-y-4">
          {lines.map((l, i) => (
            <div key={i} className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                {l.label && <div className="mb-1 font-mono text-[11px] uppercase tracking-[0.18em] text-muted">{l.label}</div>}
                <div className="break-all font-mono text-[15px] leading-relaxed text-[#4ADE80] sm:text-base">{l.line}</div>
                {l.extra && <div className="mt-1 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#9AA3C0]">{l.extra}</div>}
              </div>
              <CopyText value={l.extra ? `${l.line}\n${l.extra}` : l.line} className="mt-1" />
            </div>
          ))}
        </div>
        <p className="mt-5 font-mono text-xs leading-relaxed text-[#6B7280]">Keep these safe — change passwords immediately. Treat email:password lines as live credentials.</p>
      </section>
      {download && lines.length > 0 && (
        <button type="button" onClick={save} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line2 bg-panel px-4 py-3.5 font-semibold text-white transition hover:bg-panel2">
          <Download className="h-5 w-5" aria-hidden="true" /> Download .txt
        </button>
      )}
    </div>
  );
}
