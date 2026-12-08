import type { FormState } from '@/app/actions/types';
import ActionForm from './ActionForm';
import PasswordInput from './PasswordInput';

/** "Set new password" for someone who forgot theirs (seller → customer, admin → seller/reseller). */
export default function SetPasswordForm({ action, id, min }: { action: (prev: FormState, fd: FormData) => Promise<FormState>; id: string; min: number }) {
  return (
    <details className="w-full">
      <summary className="btn btn-ghost btn-sm cursor-pointer list-none">🔑 Set new password</summary>
      <ActionForm action={action} submit="Save new password" pendingText="Saving…" className="mt-2 max-w-sm space-y-2" buttonClass="btn btn-primary btn-sm w-full" resetOnOk>
        <input type="hidden" name="id" value={id} />
        <PasswordInput name="password" placeholder={`New password (${min}+ characters)`} aria-label="New password" autoComplete="new-password" minLength={min} required withIcon={false} />
        <PasswordInput name="confirmPassword" placeholder="Type it again" aria-label="Confirm new password" autoComplete="new-password" minLength={min} required withIcon={false} />
        <p className="text-xs text-muted">They’ll be logged out everywhere. Send them the new password privately.</p>
      </ActionForm>
    </details>
  );
}
