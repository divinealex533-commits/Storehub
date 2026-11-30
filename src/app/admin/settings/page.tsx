import type { InputHTMLAttributes } from 'react';
import { getSettings } from '@/lib/settings';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { saveSettings } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const s = await getSettings();
  const input = (name: string, label: string, value: string, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <input id={name} name={name} defaultValue={value} className="input" {...extra} />
    </div>
  );
  return (
    <>
      <PageTitle title="Settings">Site name, contacts and plan prices.</PageTitle>
      <section className="card p-6">
        <ActionForm action={saveSettings} submit="Save settings">
          <div className="grid gap-4 sm:grid-cols-2">
            {input('name', 'Site name', s.name, { required: true, maxLength: 40 })}
            {input('tagline', 'Tagline', s.tagline, { maxLength: 120 })}
            {input('whatsapp', 'Your WhatsApp number (sellers text you here)', s.whatsapp, { placeholder: '080…' })}
            {input('telegram', 'Telegram (username or link)', s.telegram)}
            {input('supportEmail', 'Support email', s.supportEmail, { type: 'email' })}
            {input('announcement', 'Announcement bar on the main site (optional)', s.announcement, { maxLength: 200 })}
          </div>
          <h2 className="pt-2 font-semibold text-white">Your commission</h2>
          <div className="max-w-xs">{input('commissionPercent', '% of every item sold in sellers’ stores', String(s.commissionPercent), { type: 'number', min: 0, max: 50, step: 'any', required: true })}</div>
          <h2 className="pt-2 font-semibold text-white">Plan prices (₦)</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {PLAN_ORDER.map((p) => input(`price${p}`, `${PLANS[p].name} (${PLANS[p].period})`, String(s.prices[p]), { type: 'number', min: 1, required: true }))}
          </div>
        </ActionForm>
      </section>
    </>
  );
}
