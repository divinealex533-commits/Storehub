import type { InputHTMLAttributes } from 'react';
import { getSettings } from '@/lib/settings';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { saveSettings } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import { prisma } from '@/lib/db';
import { naira } from '@/lib/format';

export const metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const s = await getSettings();
  const cashback = await prisma.walletTx.aggregate({ where: { type: 'CASHBACK' }, _sum: { amount: true } });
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
            {input('whatsappChannel', 'WhatsApp channel link (shown in the footer)', s.whatsappChannel, { placeholder: 'https://whatsapp.com/channel/…' })}
            {input('numbersUrl', 'Your numbers / OTP website (shown on the home page)', s.numbersUrl, { placeholder: 'https://www.deedeeverify.co' })}
            {input('boostingUrl', 'Your boosting website (shown on the home page)', s.boostingUrl, { placeholder: 'https://www.elmaboost.space' })}
            {input('supportEmail', 'Support email', s.supportEmail, { type: 'email' })}
            {input('announcement', 'Announcement bar on the main site (optional)', s.announcement, { maxLength: 200 })}
          </div>
          <h2 className="pt-2 font-semibold text-white">Money</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {input('commissionPercent', 'Your commission: % of every item sold', String(s.commissionPercent), { type: 'number', min: 0, max: 50, step: 'any', required: true })}
            {input('cashbackPercent', 'Cashback to buyers: % back into their wallet on every purchase (0 = off)', String(s.cashbackPercent), { type: 'number', min: 0, max: 10, step: '0.1', required: true })}
            {input('minWithdrawal', 'Smallest withdrawal a seller can ask for (₦)', String(s.minWithdrawal), { type: 'number', min: 100, required: true })}
          </div>
          <p className="text-xs text-muted">Cashback comes out of your commission (never more than it) and is taken back if the order is refunded. Paid to buyers so far: {naira(cashback._sum.amount ?? 0)}.</p>
          <h2 className="pt-2 font-semibold text-white">Bad log reports</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {input('problemWindowHours', 'Buyers can report a bad log within (hours after buying)', String(s.problemWindowHours), { type: 'number', min: 1, max: 720, required: true })}
            {input('sellerReplyHours', 'Sellers must replace or refund within (hours)', String(s.sellerReplyHours), { type: 'number', min: 1, max: 168, required: true })}
          </div>
          <h2 className="pt-2 font-semibold text-white">Online checkout</h2>
          <p className="text-sm text-muted">
            Each also needs its secret key in Vercel → Settings → Environment Variables:{' '}
            Flutterwave {process.env.FLW_SECRET_KEY ? <span className="text-success">key found ✓</span> : <span className="text-warn">FLW_SECRET_KEY missing</span>},{' '}
            Paystack {process.env.PAYSTACK_SECRET_KEY ? <span className="text-success">key found ✓</span> : <span className="text-warn">PAYSTACK_SECRET_KEY missing</span>}.
          </p>
          <div className="flex flex-wrap gap-6 text-sm text-soft">
            <label className="flex items-center gap-2"><input type="checkbox" name="flutterwave" defaultChecked={s.flutterwave} className="h-4 w-4 accent-accent" /> Flutterwave</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="paystack" defaultChecked={s.paystack} className="h-4 w-4 accent-accent" /> Paystack</label>
          </div>
          <h2 className="pt-2 font-semibold text-white">Customer reports</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {input('reportLimit', 'Reports before a store is paused (0 = never)', String(s.reportLimit), { type: 'number', min: 0, required: true })}
            {input('reportFee', 'Fee to reopen a paused store (₦)', String(s.reportFee), { type: 'number', min: 0, required: true })}
          </div>
          <h2 className="pt-2 font-semibold text-white">Plan prices (₦)</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {PLAN_ORDER.map((p) => input(`price${p}`, `${PLANS[p].name} (${PLANS[p].period})`, String(s.prices[p]), { type: 'number', min: 1, required: true }))}
          </div>
        </ActionForm>
      </section>
    </>
  );
}
