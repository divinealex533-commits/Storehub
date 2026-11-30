'use client';

import type { ReactNode } from 'react';
import type { FormState } from '@/app/actions/types';
import FormMessage from './FormMessage';
import SubmitButton from './SubmitButton';
import { compressField, useActionForm } from './useActionForm';

/**
 * A form wired to a server action: shows the error / success message and a busy button.
 * compress: name of an image field to shrink before upload.
 */
export default function ActionForm({
  action,
  children,
  submit,
  pendingText = 'Saving…',
  className = 'space-y-4',
  buttonClass,
  resetOnOk,
  compress,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  children: ReactNode;
  submit: ReactNode;
  pendingText?: string;
  className?: string;
  buttonClass?: string;
  resetOnOk?: boolean;
  compress?: string;
}) {
  const { state, pending, onSubmit, ref } = useActionForm(action, { resetOnOk, transform: compress ? compressField(compress) : undefined });
  return (
    <form ref={ref} onSubmit={onSubmit} className={className}>
      {children}
      <FormMessage state={state} />
      <SubmitButton pending={pending} pendingText={pendingText} className={buttonClass}>
        {submit}
      </SubmitButton>
    </form>
  );
}
