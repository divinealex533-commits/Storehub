'use client';

import { useActionState, useEffect, useRef } from 'react';
import { SendHorizontal } from 'lucide-react';
import type { FormState } from '@/app/actions/types';

/** Message box + send button; clears itself after sending. Enter sends, Shift+Enter makes a new line. */
export default function ChatForm({ action, hidden, placeholder = 'Type a message…', initial = '' }: { action: (prev: FormState, fd: FormData) => Promise<FormState>; hidden: Record<string, string>; placeholder?: string; initial?: string }) {
  const [state, formAction, pending] = useActionState(action, {} as FormState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state && 'ok' in state && state.ok) {
      const ta = ref.current?.querySelector('textarea');
      if (ta) ta.value = '';
    }
  }, [state]);
  return (
    <form ref={ref} action={formAction} className="space-y-1">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor="chat-body">Message</label>
        <textarea
          id="chat-body"
          name="body"
          rows={2}
          maxLength={1000}
          required
          defaultValue={initial}
          placeholder={placeholder}
          className="input min-h-[48px] flex-1 resize-none py-2.5"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
              e.preventDefault();
              ref.current?.requestSubmit();
            }
          }}
        />
        <button disabled={pending} aria-label="Send" className="btn btn-primary h-12 w-12 shrink-0 p-0">
          <SendHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {state && 'error' in state && state.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  );
}
