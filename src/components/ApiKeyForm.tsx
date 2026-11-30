'use client';

import { useActionState } from 'react';
import { createApiKey } from '@/app/actions/customer';
import CopyButton from './CopyButton';
import SubmitButton from './SubmitButton';
import StoreFields from './StoreFields';

export default function ApiKeyForm({ storeId, base }: { storeId: string; base: string }) {
  const [state, action, pending] = useActionState(createApiKey, undefined);
  return (
    <form action={action} className="space-y-3">
      <StoreFields storeId={storeId} base={base} />
      <div className="flex gap-2">
        <label htmlFor="key-name" className="sr-only">Key name</label>
        <input id="key-name" name="name" placeholder="Key name, e.g. My website" className="input" />
        <SubmitButton pending={pending} pendingText="…" className="btn btn-primary shrink-0">Create key</SubmitButton>
      </div>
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
