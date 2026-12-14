import type { ReactNode } from 'react';
import AutoRefresh from './AutoRefresh';

export type ChatMsg = { id: string; sender: string; body: string; createdAt: Date };

const time = (d: Date) =>
  d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });

/** A conversation: bubbles (mine on the right), newest at the bottom, refreshing every few seconds. */
export default function ChatThread({ messages, me, names, form, empty }: { messages: ChatMsg[]; me: 'buyer' | 'seller' | 'admin'; names: Record<string, string>; form: ReactNode; empty?: string }) {
  return (
    <div className="card flex flex-col overflow-hidden">
      <AutoRefresh seconds={8} />
      <div className="flex max-h-[60vh] min-h-[280px] flex-col-reverse overflow-y-auto p-4">
        <div className="space-y-3">
          {messages.length === 0 && <p className="py-10 text-center text-sm text-muted">{empty ?? 'No messages yet. Say hello 👋'}</p>}
          {messages.map((m) => {
            const mine = m.sender === me;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${mine ? 'rounded-br-md bg-accent text-white' : m.sender === 'admin' ? 'rounded-bl-md border border-warn/40 bg-[#3D2E0A]/60 text-white' : 'rounded-bl-md bg-panel2 text-white'}`}>
                  {!mine && <div className={`mb-0.5 text-xs font-semibold ${m.sender === 'admin' ? 'text-warn' : 'text-accent-text'}`}>{names[m.sender] ?? m.sender}</div>}
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.body}</p>
                  <div className={`mt-1 text-right text-[11px] ${mine ? 'text-white/70' : 'text-muted'}`}>{time(m.createdAt)}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="border-t border-line p-3">{form}</div>
    </div>
  );
}
