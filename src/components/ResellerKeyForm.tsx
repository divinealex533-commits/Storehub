'use client';

import { useActionState } from 'react';
import { createResellerKey } from '@/app/actions/reseller';
import CopyButton from './CopyButton';
import SubmitButton from './SubmitButton';

export default function ResellerKeyForm() {
  const [state, action, pending] = useActionState(createResellerKey, undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="key-name" className="label">Key name</label>
          <input id="key-name" name="name" placeholder="My website" className="input" />
        </div>
        <div>
          <label htmlFor="key-purpose" className="label">What will you use it for?</label>
          <input id="key-purpose" name="purpose" required placeholder="mylogs.com resells Resellers Marketplace products" className="input" />
        </div>
      </div>
      <SubmitButton pending={pending} pendingText="Creating…">Request API key</SubmitButton>
      {state?.error && <p role="alert" className="alert-error">{state.error}</p>}
      {state?.key && (
        <div className="alert-ok space-y-2">
          <p>{state.ok}</p>
          <div className="flex items-center gap-2 rounded-lg bg-black/30 px-3 py-2">
            <code className="min-w-0 flex-1 break-all font-mono text-xs text-white">{state.key}</code>
            <CopyButton value={state.key} label="API key" />
          </div>
        </div>
      )}
    </form>
  );
}
