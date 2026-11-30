'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import CopyButton from '../CopyButton';

/** A password or detail that's hidden until tapped, with a copy button. */
export default function SecretField({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg bg-ink px-3 py-2">
      <span className="w-16 shrink-0 text-xs text-muted">{label}</span>
      <span className={`min-w-0 flex-1 break-all text-sm text-white ${mono ? 'font-mono' : ''}`}>{shown ? value : '•'.repeat(Math.min(12, Math.max(6, value.length)))}</span>
      <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? `Hide ${label}` : `Show ${label}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white">
        {shown ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
      <CopyButton value={value} label={label} />
    </div>
  );
}
