'use client';

import { useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';

/**
 * "Share" for a product: on phones it opens the share sheet with a ready-made picture
 * (WhatsApp → My status, Instagram story…). Elsewhere: download the picture, send on WhatsApp, or copy the link.
 */
export default function ShareProduct({ listingId, title, price, url, className = '', label = 'Share' }: { listingId: string; title: string; price: string; url: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const image = `/api/listings/${listingId}/share`;
  const text = `🔥 ${title} for ${price}\n⚡ Instant delivery after payment\n👉 Buy here: ${url}`;

  const share = async () => {
    setBusy(true);
    try {
      const blob = await (await fetch(image)).blob();
      const file = new File([blob], 'product.png', { type: blob.type || 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text, title });
        return;
      }
      setOpen(true);
    } catch (e) {
      // The person closed the share sheet: nothing to do
      if ((e as Error)?.name !== 'AbortError') setOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <>
      <button type="button" onClick={share} disabled={busy} className={className || 'btn btn-ghost btn-sm'}>
        <Share2 className="h-4 w-4" aria-hidden="true" /> {busy ? 'Preparing…' : label}
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label="Share this product" className="w-full max-w-sm rounded-3xl border border-line2 bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-white">Share this product</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt={`${title}, ${price}`} className="mx-auto mt-4 aspect-[9/16] w-40 rounded-xl border border-line object-cover" />
            <p className="mt-3 text-center text-xs text-muted">Download the picture and post it on your WhatsApp Status with the link.</p>
            <div className="mt-4 grid gap-2">
              <a href={image} download={`${title.slice(0, 40)}.png`} className="btn btn-primary w-full">
                <Download className="h-4 w-4" aria-hidden="true" /> Download picture
              </a>
              <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="btn w-full bg-whatsapp text-white hover:opacity-90">
                Send on WhatsApp
              </a>
              <button type="button" onClick={copy} className="btn btn-ghost w-full">
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy text and link'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
