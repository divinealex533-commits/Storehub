'use client';

import { useState } from 'react';

/** "Forgot password?" → tells the person who can change it for them, with a chat button. */
export default function ForgotPassword({ who, href, label = 'Message on WhatsApp' }: { who: string; href: string | null; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 text-center">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-sm font-semibold text-accent-text hover:underline">
        Forgot password?
      </button>
      {open && (
        <div className="mt-3 space-y-3 rounded-xl border border-line2 bg-panel2/70 p-4 text-left text-sm">
          <p className="text-soft">
            <span className="emoji" aria-hidden="true">🔑</span> To change your password, text <b className="text-white">{who}</b>. Tell them the email you signed up with and they will set a new password for you.
          </p>
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="btn w-full bg-whatsapp text-white hover:opacity-90">{label}</a>
          ) : (
            <p className="text-xs text-muted">Contact details haven’t been added yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
