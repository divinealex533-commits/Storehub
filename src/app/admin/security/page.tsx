import QRCode from 'qrcode';
import { requireAdmin } from '@/lib/auth';
import { decrypt } from '@/lib/crypto';
import { getSettings } from '@/lib/settings';
import { groupKey, totpUri } from '@/lib/totp';
import { cancelTwoFactorSetup, confirmTwoFactorSetup, disableTwoFactor, startTwoFactorSetup } from '@/app/actions/auth';
import ActionForm from '@/components/ActionForm';
import CopyButton from '@/components/CopyButton';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import PasswordInput from '@/components/PasswordInput';

export const metadata = { title: 'Security' };
export const dynamic = 'force-dynamic';

const codeInput = (
  <div>
    <label htmlFor="code" className="label">6-digit code from the app</label>
    <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required placeholder="123 456" className="input max-w-[200px] font-mono text-lg tracking-[0.3em]" />
  </div>
);

export default async function SecurityPage() {
  const admin = await requireAdmin();
  const s = await getSettings();
  let secret: string | null = null;
  if (admin.totpSecret && !admin.totpEnabled) {
    try {
      secret = decrypt(admin.totpSecret);
    } catch {
      secret = null;
    }
  }
  const qr = secret ? await QRCode.toString(totpUri(secret, admin.email, s.name), { type: 'svg', margin: 1, width: 220, color: { dark: '#000000', light: '#ffffff' } }) : null;

  return (
    <>
      <PageTitle title="Security">Protect your admin account with two-step login.</PageTitle>
      <Help
        steps={[
          'Two-step login means logging in needs your password and a 6-digit code from an app on your phone. A stolen password alone is no longer enough.',
          'Use any authenticator app: Google Authenticator, Microsoft Authenticator or Authy (free on Play Store / App Store).',
          'Lost your phone? In Vercel → Settings → Environment Variables add ADMIN_RESET_2FA = 1, redeploy, log in, then delete that variable and redeploy again. Then set two-step login up again here.',
        ]}
      />

      {admin.totpEnabled ? (
        <section className="card space-y-4 p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F3B2C] text-xl" aria-hidden="true">✅</span>
            <div>
              <h2 className="text-lg font-semibold text-white">Two-step login is on</h2>
              <p className="text-sm text-muted">Every login to {admin.email} needs a code from your authenticator app.</p>
            </div>
          </div>
          <details className="rounded-xl border border-line p-4">
            <summary className="cursor-pointer text-sm font-semibold text-soft">Turn off two-step login</summary>
            <ActionForm action={disableTwoFactor} submit="Turn off" pendingText="Turning off…" className="mt-4 max-w-md space-y-4" buttonClass="btn btn-danger">
              <div>
                <label htmlFor="password" className="label">Your password</label>
                <PasswordInput id="password" name="password" autoComplete="current-password" required />
              </div>
              {codeInput}
            </ActionForm>
          </details>
        </section>
      ) : secret && qr ? (
        <section className="card grid gap-6 p-6 md:grid-cols-[auto_1fr]">
          <div className="space-y-3">
            <div className="rounded-2xl bg-white p-3" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="max-w-[244px] text-center text-xs text-muted">Scan with your authenticator app</p>
          </div>
          <div className="space-y-5">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-soft">
              <li>Open your authenticator app and tap <b className="text-white">+</b> → <b className="text-white">Scan a QR code</b>.</li>
              <li>Scan the code on the left. (Can’t scan? Choose “Enter a setup key” and type the key below.)</li>
              <li>Type the 6-digit code the app shows to finish.</li>
            </ol>
            <div>
              <div className="label">Setup key</div>
              <div className="flex items-center gap-2 rounded-lg bg-ink px-3 py-2">
                <span className="min-w-0 flex-1 break-all font-mono text-sm text-white">{groupKey(secret)}</span>
                <CopyButton value={secret} label="Setup key" />
              </div>
              <p className="mt-1 text-xs text-muted">Write this key down and keep it safe. It lets you add your account to a new phone.</p>
            </div>
            <ActionForm action={confirmTwoFactorSetup} submit="Turn on two-step login" pendingText="Checking…" className="space-y-4">
              {codeInput}
            </ActionForm>
            <ActionForm action={cancelTwoFactorSetup} submit="Cancel setup" pendingText="…" className="space-y-2" buttonClass="btn btn-ghost btn-sm">
              <span className="hidden" />
            </ActionForm>
          </div>
        </section>
      ) : (
        <section className="card space-y-4 p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#3D2E0A] text-xl" aria-hidden="true">⚠️</span>
            <div>
              <h2 className="text-lg font-semibold text-white">Two-step login is off</h2>
              <p className="text-sm text-muted">Your admin account controls all the money on the site. Turn this on.</p>
            </div>
          </div>
          <ActionForm action={startTwoFactorSetup} submit="Set up two-step login" pendingText="Preparing…" className="space-y-2">
            <span className="hidden" />
          </ActionForm>
        </section>
      )}
    </>
  );
}
