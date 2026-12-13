'use client';

import { useState } from 'react';
import { MessageCircle } from 'lucide-react';

/** International wa.me number from a Nigerian or international phone number. */
function intl(raw: string) {
  const n = raw.replace(/\D/g, '');
  if (!n) return '';
  return n.length === 11 && n.startsWith('0') ? `234${n.slice(1)}` : n;
}

/**
 * Opens WhatsApp with a ready-made message to the customer. With a number it goes straight to
 * their chat; without one, WhatsApp lets you pick the contact.
 */
export default function WhatsAppNotify({ message, label = 'Message on WhatsApp' }: { message: string; label?: string }) {
  const [phone, setPhone] = useState('');
  const [text, setText] = useState(message);
  const num = intl(phone);
  const href = `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
  return (
    <div className="space-y-2">
      <label className="block text-xs text-muted">
        Their WhatsApp number (optional)
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="080… or leave empty to choose in WhatsApp" className="input mt-1 py-2 text-sm" />
      </label>
      <label className="block text-xs text-muted">
        Message
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className="input mt-1 py-2 text-sm leading-relaxed" />
      </label>
      <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-sm w-full bg-whatsapp text-white hover:opacity-90">
        <MessageCircle className="h-4 w-4" aria-hidden="true" /> {label}
      </a>
    </div>
  );
}
