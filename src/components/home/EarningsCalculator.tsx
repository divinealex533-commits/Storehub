'use client';

import { useState } from 'react';

type PlanPrice = { key: string; name: string; months: number; price: number };

const fmt = (n: number) => '₦' + Math.round(n).toLocaleString('en-NG');

/** "How much could I make?": price × sales per day, minus the site's cut and the plan cost. */
export default function EarningsCalculator({ plans, commission }: { plans: PlanPrice[]; commission: number }) {
  const [price, setPrice] = useState(3000);
  const [perDay, setPerDay] = useState(10);
  const [plan, setPlan] = useState(plans[1]?.key ?? plans[0]!.key);
  const p = plans.find((x) => x.key === plan) ?? plans[0]!;

  const salesMonth = price * perDay * 30;
  const cut = (salesMonth * commission) / 100;
  const planPerMonth = p.price / p.months;
  const profit = salesMonth - cut - planPerMonth;

  return (
    <div className="card glow-card grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_1.1fr]">
      <div className="space-y-6">
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="calc-price" className="label mb-0">Average price per log</label>
            <span className="font-display text-lg font-bold text-white">{fmt(price)}</span>
          </div>
          <input id="calc-price" type="range" min={500} max={50000} step={500} value={price} onChange={(e) => setPrice(Number(e.target.value))} className="mt-3 w-full accent-accent" />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="calc-day" className="label mb-0">Logs sold per day</label>
            <span className="font-display text-lg font-bold text-white">{perDay}</span>
          </div>
          <input id="calc-day" type="range" min={1} max={200} value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} className="mt-3 w-full accent-accent" />
        </div>
        <fieldset>
          <legend className="label">Plan</legend>
          <div className="grid grid-cols-3 gap-2">
            {plans.map((x) => (
              <button
                key={x.key}
                type="button"
                onClick={() => setPlan(x.key)}
                aria-pressed={plan === x.key}
                className={`rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${plan === x.key ? 'border-accent bg-accent/15 text-white' : 'border-line2 text-soft hover:text-white'}`}
              >
                {x.name}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#1B1747] to-[#0F1A33] p-6">
        <div>
          <p className="text-sm text-muted">You could keep every month</p>
          <p className="mt-1 font-display text-[clamp(36px,6vw,56px)] font-bold leading-none text-success">{fmt(Math.max(0, profit))}</p>
        </div>
        <dl className="mt-6 space-y-2.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Sales ({perDay * 30} logs)</dt><dd className="text-white">{fmt(salesMonth)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Site commission ({commission}%)</dt><dd className="text-soft">−{fmt(cut)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{p.name} plan (per month)</dt><dd className="text-soft">−{fmt(planPerMonth)}</dd></div>
          <div className="flex justify-between border-t border-white/10 pt-2.5 font-semibold"><dt className="text-white">You keep</dt><dd className="text-success">{fmt(Math.max(0, profit))}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-muted">An estimate, before your own cost of the logs.</p>
      </div>
    </div>
  );
}
