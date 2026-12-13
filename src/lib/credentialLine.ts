import { decryptSecret } from './crypto';
import type { CredentialLine } from '@/components/CredentialsBox';

export function secretOf(enc: string) {
  try {
    return decryptSecret(enc);
  } catch {
    return { password: '(could not read)', notes: '' };
  }
}

/** "login:password" + details, the way the buyer pastes it. */
export function credentialLine(login: string, enc: string, label?: string): CredentialLine {
  const s = secretOf(enc);
  return { line: s.password ? `${login}:${s.password}` : login, extra: s.notes || undefined, label };
}
