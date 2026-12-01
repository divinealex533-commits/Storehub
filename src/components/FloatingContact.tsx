'use client';

import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import CopyButton from './CopyButton';

/** Floating chat button (bottom right). Tap it to see the site's WhatsApp number. */
export default function FloatingContact({ number, link, siteName }: { number: string; link: string; siteName: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);
  const pretty = number.replace(/^(\d{4})(\d{3})(\d+)$/, '$1 $2 $3');
  return (
    <div ref={box} className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3 print:hidden">
      {open && (
        <div role="dialog" aria-label="Contact us on WhatsApp" className="w-[min(300px,calc(100vw-40px))] overflow-hidden rounded-2xl border border-line2 bg-panel shadow-2xl">
          <div className="bg-[#25D366] px-4 py-3 text-white">
            <div className="font-semibold">Chat with us</div>
            <div className="text-xs text-white/85">{siteName} support · usually replies fast</div>
          </div>
          <div className="space-y-3 p-4">
            <div>
              <div className="text-xs text-muted">WhatsApp</div>
              <div className="flex items-center gap-2">
                <span className="flex-1 font-mono text-lg font-semibold text-white">{pretty}</span>
                <CopyButton value={number} label="Number" />
              </div>
            </div>
            <a href={link} target="_blank" rel="noopener noreferrer" className="btn w-full bg-[#25D366] text-white hover:bg-[#1ebe5b]">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp
            </a>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? 'Close contact' : 'Contact us on WhatsApp'}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg shadow-black/40 transition hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {open ? <X className="h-6 w-6" aria-hidden="true" /> : <MessageCircle className="h-7 w-7" aria-hidden="true" />}
      </button>
    </div>
  );
}
