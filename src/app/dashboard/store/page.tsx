import type { InputHTMLAttributes } from 'react';
import ImageInput from '@/components/ImageInput';
import { THEME_STYLES, themeStyleOf } from '@/lib/storeTier';
import { requireSeller } from '@/lib/auth';
import { features, hasPlan } from '@/lib/plans';
import { saveStoreSettings, saveTheme } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Store settings' };
export const dynamic = 'force-dynamic';

export default async function StoreSettingsPage() {
  const { store } = await requireSeller();
  const f = features(store);
  const field = (name: string, label: string, value: string, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <input id={name} name={name} defaultValue={value} className="input" {...extra} />
    </div>
  );

  return (
    <>
      <PageTitle title="Store settings">How your store looks and where your customers pay.</PageTitle>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Store details</h2>
        <ActionForm action={saveStoreSettings} submit="Save settings">
          <div className="grid gap-4 sm:grid-cols-2">
            {field('name', 'Store name', store.name, { required: true, maxLength: 40 })}
            <div>
              <span className="label">Store link</span>
              <div className="input truncate font-mono text-sm text-muted">/s/{store.slug}</div>
            </div>
          </div>
          <div>
            <label htmlFor="bio" className="label">About your store</label>
            <textarea id="bio" name="bio" rows={3} defaultValue={store.bio} maxLength={400} className="input" placeholder="What you sell, delivery time, guarantees…" />
          </div>
          <h3 className="pt-2 font-semibold text-white">Your bank account (withdrawals are paid here)</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            {field('bankName', 'Bank', store.bankName, { placeholder: 'e.g. Opay' })}
            {field('accountNumber', 'Account number', store.accountNumber, { inputMode: 'numeric' })}
            {field('accountName', 'Account name', store.accountName)}
          </div>
          <h3 className="pt-2 font-semibold text-white">Stock</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {field('lowStockAt', 'Warn me when stock is at or below', String(store.lowStockAt), { type: 'number', min: 0, max: 1000 })}
            <label className="flex items-center gap-2 self-end pb-3 text-sm text-soft"><input type="checkbox" name="hideSoldOut" defaultChecked={store.hideSoldOut} className="h-4 w-4 accent-accent" /> Hide sold-out products from my store</label>
          </div>
          <h3 className="pt-2 font-semibold text-white">Contacts shown on your store</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {field('whatsapp', 'WhatsApp number', store.whatsapp, { placeholder: '080…' })}
            {field('telegram', 'Telegram (username or link)', store.telegram, { placeholder: '@mystore' })}
          </div>
          {hasPlan(store.plan, 'STANDARD') && (
            <>
              <h3 className="pt-2 font-semibold text-white">Referrals</h3>
              <p className="text-sm text-muted">A customer earns this percentage of a friend’s first wallet top-up, paid into their wallet.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {field('referralPercent', 'Bonus %', String(store.referralPercent), { type: 'number', min: 0, max: 50 })}
                {field('referralMinDeposit', 'Minimum top-up for a bonus (₦)', String(store.referralMinDeposit / 100), { type: 'number', min: 0 })}
              </div>
            </>
          )}
        </ActionForm>
      </section>

      {f.theme ? (
        <section className="card p-6">
          <h2 className="mb-1 text-lg font-semibold text-white">Theme</h2>
          <p className="mb-4 text-sm text-muted">Your logo, brand colour, website style, headline and announcement bar.</p>
          <ActionForm action={saveTheme} submit="Save theme" compress="logo">
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <div>
                <label htmlFor="accentColor" className="label">Brand colour</label>
                <input id="accentColor" name="accentColor" type="color" defaultValue={store.accentColor} className="h-12 w-24 cursor-pointer rounded-xl border border-line2 bg-panel2 p-1" />
              </div>
              {field('tagline', 'Banner headline', store.tagline, { maxLength: 120, placeholder: 'Fresh logs delivered instantly' })}
            </div>
            <fieldset>
              <legend className="label">Website style</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {Object.entries(THEME_STYLES).map(([key, t]) => (
                  <label key={key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line2 p-3 has-[:checked]:border-accent has-[:checked]:bg-accent/10">
                    <input type="radio" name="themeStyle" value={key} defaultChecked={themeStyleOf(store.themeStyle) === key} className="mt-1 accent-accent" />
                    <span><span className="block font-semibold text-white">{t.name}</span><span className="text-xs text-muted">{t.hint}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            {field('announcement', 'Scrolling announcement bar (optional)', store.announcement, { maxLength: 200, placeholder: '20% off all Instagram logs this week!' })}
            <div>
              <label htmlFor="logo" className="label">Logo</label>
              <div className="flex items-center gap-4">
                {store.logoAt && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/stores/${store.id}/logo?v=${store.logoAt.getTime()}`} alt="Current logo" className="h-14 w-14 rounded-xl border border-line object-cover" />
                )}
                <ImageInput id="logo" name="logo" maxSide={512} className="input py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" />
              </div>
              {store.logoAt && <label className="mt-2 flex items-center gap-2 text-sm text-soft"><input type="checkbox" name="removeLogo" className="accent-accent" /> Remove logo</label>}
            </div>
          </ActionForm>
        </section>
      ) : (
        <Locked live={f.live} need="Yearly" />
      )}
    </>
  );
}
