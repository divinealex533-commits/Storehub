import type { PaymentProvider } from '@prisma/client';

const INFO: Record<string, { name: string; hint: string; color: string }> = {
  FLUTTERWAVE: { name: 'Flutterwave', hint: 'Card, bank transfer, USSD', color: '#F5A623' },
  PAYSTACK: { name: 'Paystack', hint: 'Card, bank transfer, USSD', color: '#0BA4DB' },
  WALLET: { name: 'Wallet', hint: 'Instant, from your balance', color: '#22C55E' },
  BALANCE: { name: 'My earnings', hint: 'From your seller balance', color: '#22C55E' },
};

/** "How do you want to pay?" choices. Sends the choice as "method". */
export default function PayMethods({ providers, extra, label = 'Pay with' }: { providers: PaymentProvider[]; extra?: { key: 'WALLET' | 'BALANCE'; hint?: string }; label?: string }) {
  const options = [...(extra ? [extra.key] : []), ...providers];
  if (!options.length) return <p className="alert-error">Online payment isn’t set up yet. Please contact support.</p>;
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="grid gap-2">
        {options.map((k, i) => (
          <label key={k} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line2 bg-panel2 px-3 py-3 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/10">
            <input type="radio" name="method" value={k} defaultChecked={i === 0} className="accent-accent" />
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ background: INFO[k]!.color }} />
            <span className="flex-1"><span className="font-semibold text-white">{INFO[k]!.name}</span> <span className="text-muted">· {extra?.key === k && extra.hint ? extra.hint : INFO[k]!.hint}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
