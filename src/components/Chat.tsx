'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Hash, Loader2, Send, User } from 'lucide-react';

type Msg = { id: string; body: string; at: string; senderId: string; name: string; store: string; admin: boolean; pro: boolean };
type Contact = { id: string; name: string; store: string };

const dmRoom = (a: string, b: string) => `dm:${[a, b].sort().join(':')}`;

/** Sellers chat: the general room for all sellers plus private messages. Polls for new messages. */
export default function Chat() {
  const [me, setMe] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [room, setRoom] = useState('general');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState('');
  const bottom = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);

  useEffect(() => {
    fetch('/api/chat?contacts=1')
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        else {
          setMe(d.me);
          setContacts(d.contacts);
        }
      })
      .catch(() => setError('Could not load the chat.'));
  }, []);

  const load = useCallback(
    async (fresh: boolean) => {
      const after = fresh ? null : last.current;
      const r = await fetch(`/api/chat?room=${encodeURIComponent(room)}${after ? `&after=${encodeURIComponent(after)}` : ''}`).catch(() => null);
      if (!r) return;
      const d = await r.json();
      if (d.error) return setError(d.error);
      const list: Msg[] = d.messages;
      if (list.length) last.current = list[list.length - 1]!.at;
      setMessages((m) => {
        if (fresh) return list;
        const seen = new Set(m.map((x) => x.id));
        return [...m, ...list.filter((x) => !seen.has(x.id))];
      });
      setLoading(false);
    },
    [room],
  );

  useEffect(() => {
    setLoading(true);
    setMessages([]);
    last.current = null;
    load(true);
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') load(false);
    }, 4000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room, body }) }).catch(() => null);
    setSending(false);
    const d = r ? await r.json() : { error: 'Could not send.' };
    if (d.error) return setError(d.error);
    setError('');
    setText('');
    load(false);
  };

  const current = room === 'general' ? null : contacts.find((c) => dmRoom(me, c.id) === room);
  const shown = contacts.filter((c) => `${c.name} ${c.store}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="card grid h-[calc(100vh-12rem)] min-h-[480px] overflow-hidden md:grid-cols-[240px_1fr]">
      <aside className="hidden flex-col border-r border-line md:flex">
        <button
          type="button"
          onClick={() => setRoom('general')}
          className={`flex items-center gap-2 border-b border-line px-4 py-3 text-left font-semibold ${room === 'general' ? 'bg-accent/15 text-white' : 'text-soft hover:bg-panel2'}`}
        >
          <Hash className="h-4 w-4" aria-hidden="true" /> All sellers
        </button>
        <div className="px-3 pt-3">
          <label htmlFor="chat-filter" className="sr-only">Find a seller</label>
          <input id="chat-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Message a seller…" className="input py-2 text-sm" />
        </div>
        <ul className="flex-1 overflow-y-auto p-2">
          {shown.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setRoom(dmRoom(me, c.id))}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${room === dmRoom(me, c.id) ? 'bg-accent/15 text-white' : 'text-soft hover:bg-panel2'}`}
              >
                <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0"><span className="block truncate">{c.name}</span>{c.store && <span className="block truncate text-xs text-muted">{c.store}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-h-0 flex-col">
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <select aria-label="Conversation" value={room} onChange={(e) => setRoom(e.target.value)} className="input py-2 text-sm md:hidden">
            <option value="general"># All sellers</option>
            {contacts.map((c) => <option key={c.id} value={dmRoom(me, c.id)}>{c.name}{c.store ? ` (${c.store})` : ''}</option>)}
          </select>
          <h2 className="hidden font-semibold text-white md:block">{current ? `${current.name}${current.store ? ` · ${current.store}` : ''}` : '# All sellers'}</h2>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
          {loading ? (
            <div className="flex justify-center py-10 text-muted"><Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /></div>
          ) : messages.length ? (
            messages.map((m) => {
              const mine = m.senderId === me;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 ${mine ? 'bg-accent text-white' : 'bg-panel2'}`}>
                    {!mine && (
                      <div className="mb-0.5 flex items-center gap-1.5 text-xs font-semibold text-accent-text">
                        {m.name}
                        {m.store && <span className="font-normal text-muted">· {m.store}</span>}
                        {m.admin && <span className="badge bg-accent px-1.5 py-0 text-white">Admin</span>}
                        {m.pro && <span className="badge bg-[#3D2E0A] px-1.5 py-0 text-warn">PRO</span>}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words text-[15px]">{m.body}</p>
                    <div className={`mt-0.5 text-right text-[11px] ${mine ? 'text-white/70' : 'text-muted'}`}>
                      {new Date(m.at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' })}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="py-10 text-center text-muted">No messages yet. Say hello!</p>
          )}
          <div ref={bottom} />
        </div>
        {error && <p role="alert" className="alert-error mx-4 mb-2">{error}</p>}
        <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
          <label htmlFor="chat-input" className="sr-only">Message</label>
          <input id="chat-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Type a message…" autoComplete="off" className="input" />
          <button type="submit" disabled={sending || !text.trim()} className="btn btn-primary" aria-label="Send">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          </button>
        </form>
      </section>
    </div>
  );
}
