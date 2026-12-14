import Link from 'next/link';
import { cardPrice } from '@/lib/cardPrice';
import OurPlatforms from '@/components/OurPlatforms';
import BoostBanner from '@/components/BoostBanner';
import NumbersBanner from '@/components/NumbersBanner';
import TopSellers from '@/components/TopSellers';
import DealsStrip from '@/components/DealsStrip';
import { stockOf } from '@/lib/stock';
import CategoryIcon from '@/components/CategoryIcon';
import { Check, Minus } from 'lucide-react';
import { prisma } from '@/lib/db';
import { listingCardInclude, publicListingWhere } from '@/lib/marketplace';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import EarningsCalculator from '@/components/home/EarningsCalculator';
import ProductCard from '@/components/ProductCard';

export const dynamic = 'force-dynamic';

/** Which plan includes each feature (for the comparison table). */
const COMPARE: { label: string; plans: [boolean, boolean, boolean] }[] = [
  { label: 'Your own store website & seller dashboard', plans: [true, true, true] },
  { label: 'Listing pool, logs pool & users pool', plans: [true, true, true] },
  { label: 'Flutterwave & Paystack checkout', plans: [true, true, true] },
  { label: 'Earnings balance & withdrawals', plans: [true, true, true] },
  { label: 'Your own domain (we set it up)', plans: [true, true, true] },
  { label: 'Sellers chat & reviews', plans: [true, true, true] },
  { label: 'Upgraded website: live stats, sorting, new arrivals, reviews', plans: [false, true, true] },
  { label: 'App-style phone menu for your shoppers', plans: [false, true, true] },
  { label: 'Customer wallets: buy in one tap', plans: [false, true, true] },
  { label: 'Referral system', plans: [false, true, true] },
  { label: 'Premium branded website: logo, colour, 3 styles', plans: [false, false, true] },
  { label: 'Live sales ticker, best-seller ranks, category tiles', plans: [false, false, true] },
  { label: 'No “Powered by” in your store footer', plans: [false, false, true] },
  { label: 'Coupon codes', plans: [false, false, true] },
  { label: 'Sales analytics', plans: [false, false, true] },
  { label: 'Reseller API for your customers', plans: [false, false, true] },
  { label: 'Featured first on the marketplace', plans: [false, false, true] },
];

const PLATFORMS = [
  ['📸', 'Instagram'], ['📘', 'Facebook'], ['🎵', 'TikTok'], ['🐦', 'Twitter / X'], ['👻', 'Snapchat'], ['📞', 'Google Voice'],
  ['💬', 'TextNow'], ['✉️', 'Gmail'], ['📧', 'Outlook'], ['✈️', 'Telegram'], ['🟢', 'WhatsApp'], ['🛡️', 'VPNs'],
] as const;

const FEATURES = [
  { icon: '🔑', title: 'Logs pool', text: 'Add logins one by one or paste hundreds at once. Encrypted, sold once, oldest first.' },
  { icon: '💳', title: 'Online checkout', text: 'Customers pay with Flutterwave or Paystack. Logs are delivered the second they pay.' },
  { icon: '💰', title: 'Get paid out', text: 'Every sale lands in your balance. Ask for a withdrawal to your bank any time.' },
  { icon: '🌐', title: 'Your own domain', text: 'Use our link, or ask for yourstore.com and we buy and connect it for you.' },
  { icon: '👛', title: 'Wallets & referrals', text: 'Customers top up once and buy in one tap, and earn for inviting friends.' },
  { icon: '📈', title: 'Analytics', text: 'Daily sales, best sellers, new customers and top-ups, all in one place.' },
  { icon: '🧩', title: 'Reseller API', text: 'Resellers buy from your store through our marketplace API, and yearly stores get their own API too.' },
  { icon: '💬', title: 'Sellers chat', text: 'A group for all sellers plus private messages. Share tips, find suppliers.' },
  { icon: '⭐', title: 'Reviews & trust', text: 'Buyers rate what they bought, so good sellers rise to the top.' },
];

function DashboardPreview() {
  const bars = [32, 48, 40, 64, 52, 78, 70, 92, 84, 100];
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden="true">
      <div className="hero-blob absolute -right-10 -top-10 h-56 w-56 rounded-full bg-accent/40" />
      <div className="hero-blob absolute -bottom-10 -left-6 h-48 w-48 rounded-full bg-[#22C55E]/25" style={{ animationDelay: '-6s' }} />
      <div className="card relative overflow-hidden p-5 shadow-2xl shadow-black/40">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Balance to withdraw</div>
            <div className="font-display text-3xl font-bold text-white">₦482,300</div>
          </div>
          <span className="badge bg-[#0F3B2C] text-success">+18% this week</span>
        </div>
        <div className="mt-5 flex h-24 items-end gap-1.5">
          {bars.map((h, i) => (
            <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-accent to-[#60A5FA]" style={{ height: `${h}%`, opacity: 0.55 + i * 0.045 }} />
          ))}
        </div>
        <ul className="mt-5 space-y-2 text-sm">
          {[
            ['Instagram 5K page', '₦15,000', 'Paystack'],
            ['Google Voice', '₦3,500', 'Wallet'],
            ['TikTok aged 2y', '₦9,000', 'Flutterwave'],
          ].map(([t, p, via]) => (
            <li key={t} className="flex items-center justify-between rounded-xl bg-panel2 px-3 py-2.5">
              <span className="flex items-center gap-2 text-soft"><span className="h-2 w-2 rounded-full bg-success" />{t}</span>
              <span className="text-right"><span className="font-semibold text-white">{p}</span> <span className="text-xs text-muted">· {via}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card absolute -left-4 top-8 hidden animate-float items-center gap-2 px-3 py-2 text-sm shadow-xl shadow-black/40 sm:flex">
        <span className="emoji">⚡</span><span className="text-white">Logs delivered instantly</span>
      </div>
      <div className="card absolute -right-3 bottom-10 hidden animate-float items-center gap-2 px-3 py-2 text-sm shadow-xl shadow-black/40 sm:flex" style={{ animationDelay: '-3s' }}>
        <span className="emoji">🏦</span><span className="text-white">Withdrawal paid</span>
      </div>
    </div>
  );
}

export default async function Home() {
  const s = await getSettings();
  const [products, storeCount, productCount, stock, sold, categories] = await Promise.all([
    prisma.listing.findMany({
      where: publicListingWhere(),
      include: listingCardInclude,
      orderBy: [{ store: { featured: 'desc' } }, { store: { plan: 'desc' } }, { createdAt: 'desc' }],
      take: 8,
    }),
    prisma.store.count({ where: { activeUntil: { gt: new Date() }, suspended: false, reportBlocked: false } }),
    prisma.listing.count({ where: publicListingWhere() }),
    prisma.credential.count({ where: { status: 'AVAILABLE', listing: publicListingWhere() } }),
    prisma.order.count(),
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }], select: { id: true, name: true, emoji: true, iconAt: true } }),
  ]);
  // The strip shows the admin's categories (with their uploaded icons); the built-in list is only a fallback.
  const chips = categories.length ? categories : PLATFORMS.map(([emoji, name]) => ({ id: name, name, emoji, iconAt: null }));
  const calcPlans = PLAN_ORDER.map((p) => ({ key: p, name: PLANS[p].name, months: Math.round(PLANS[p].days / 30), price: s.prices[p] }));
  const monthlyOfYearly = Math.round(s.prices.PRO / 12);
  const live = storeCount > 0;

  const faqs = [
    ['How do I get paid?', `Customers pay online with Flutterwave or Paystack. Each sale (minus the ${s.commissionPercent}% site commission) goes into your balance, and you can ask for a withdrawal to your bank account any time.`],
    ['What does it cost?', `A plan: ₦${s.prices.STARTER.toLocaleString()} a month, ₦${s.prices.STANDARD.toLocaleString()} for 3 months or ₦${s.prices.PRO.toLocaleString()} a year, plus ${s.commissionPercent}% of each item you sell. No setup fee.`],
    ['Can I use my own domain?', 'Yes. Choose “my own domain” in your dashboard and text the admin. We buy the domain and connect it, and your store opens at the root of it.'],
    ['What happens when my plan ends?', 'Your store and products are hidden until you renew. Nothing is deleted, and renewing adds the new time on top of any days left.'],
    ['Are my logs safe?', 'Passwords and extra details are encrypted. Customers only see a login after they’ve paid for it, and each login is sold once.'],
    ['What are reports?', `Customers can report a store that cheats them. At ${s.reportLimit} reports the store is paused until the seller pays a ₦${s.reportFee.toLocaleString()} fee. Unfair reports are removed by the admin.`],
  ];

  return (
    <>
      {/* ── Hero ───────────────────────────── */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="auth-glow absolute inset-0" />
        <div aria-hidden="true" className="auth-grid absolute inset-0" />
        <div className="container-x relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-line2 bg-panel/70 px-3 py-1.5 text-xs font-semibold text-soft">
              <span className="h-2 w-2 animate-pulse-dot rounded-full bg-success" /> {live ? `${storeCount} store${storeCount === 1 ? '' : 's'} selling now` : 'Now open for sellers'}
            </span>
            <h1 className="mt-5 font-display text-[clamp(38px,6.5vw,68px)] font-bold leading-[1.03] text-white">
              Your own logs store, <span className="text-gradient">ready today.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-soft">
              Get a store with its own dashboard, logs pool and customers. They pay online, logs deliver instantly, and your earnings are one tap from your bank.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/signup?as=seller" className="btn btn-primary px-7 text-base">Open your store →</Link>
              <Link href="/marketplace" className="btn btn-ghost px-7 text-base">Browse the marketplace</Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
              {['Flutterwave & Paystack', 'Instant delivery', 'Encrypted logs', 'Withdraw any time'].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><Check className="h-4 w-4 text-success" aria-hidden="true" />{t}</li>
              ))}
            </ul>
          </div>
          <DashboardPreview />
        </div>
      </section>

      {/* ── Sister boosting website ───────── */}
      <div className="container-x space-y-3 pt-2 pb-6"><BoostBanner url={s.boostingUrl} /><NumbersBanner url={s.numbersUrl} /></div>

      {/* ── Platforms marquee ──────────────── */}
      <section aria-label="What sellers sell" className="fade-x overflow-hidden border-t border-line py-5">
        <div className="flex w-max animate-marquee gap-3">
          {[...chips, ...chips].map((c, i) => (
            <span key={i} className="flex items-center gap-2 rounded-full border border-line2 bg-panel/60 px-4 py-2 text-sm text-soft">
              <CategoryIcon id={c.id} iconAt={c.iconAt} emoji={c.emoji} />
              {c.name}
            </span>
          ))}
        </div>
      </section>

      {/* ── Numbers ─────────────────────────── */}
      <section className="border-y border-line bg-panel/40">
        <div className="container-x grid grid-cols-2 gap-6 py-8 text-center md:grid-cols-4">
          {(sold > 0
            ? [
                [storeCount.toLocaleString(), 'stores selling'],
                [productCount.toLocaleString(), 'products listed'],
                [stock.toLocaleString(), 'logs in stock'],
                [sold.toLocaleString(), 'logs sold'],
              ]
            : [
                ['₦0', 'setup fee'],
                [`₦${monthlyOfYearly.toLocaleString()}`, 'a month on the yearly plan'],
                [`${100 - s.commissionPercent}%`, 'of every sale is yours'],
                ['24/7', 'instant delivery'],
              ]
          ).map(([n, l]) => (
            <div key={l}>
              <div className="font-display text-3xl font-bold text-white sm:text-4xl">{n}</div>
              <div className="mt-1 text-sm text-muted">{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ────────────────────── */}
      <section className="container-x py-16">
        <p className="eyebrow">How it works</p>
        <h2 className="h-section mt-2">Selling in four steps</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Sign up & pick a plan', 'Pay online and your store opens instantly (or pay by transfer).'],
            ['Add products & logs', 'Name, category, price, then paste your logins into the logs pool.'],
            ['Share your store', 'Use our link or your own domain. You’re also on the marketplace.'],
            ['Get paid', 'Customers pay online, logs deliver themselves, you withdraw your earnings.'],
          ].map(([t, d], i) => (
            <li key={t} className="card relative overflow-hidden p-6">
              <span aria-hidden="true" className="absolute -right-2 -top-6 font-display text-[96px] font-bold leading-none text-white/[0.04]">{i + 1}</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent font-display text-lg font-bold text-white">{i + 1}</div>
              <h3 className="mt-4 font-semibold text-white">{t}</h3>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Features ────────────────────────── */}
      <section className="container-x py-12">
        <p className="eyebrow">Everything included</p>
        <h2 className="h-section mt-2">Built for logs sellers</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card group p-6 transition hover:-translate-y-0.5 hover:border-line2">
              <span className="emoji flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.05] text-2xl transition group-hover:bg-accent/20" aria-hidden="true">{f.icon}</span>
              <h3 className="mt-4 font-semibold text-white">{f.title}</h3>
              <p className="mt-1 text-sm text-muted">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Calculator ──────────────────────── */}
      <section className="container-x py-12">
        <p className="eyebrow">Earnings calculator</p>
        <h2 className="h-section mt-2">How much could you make?</h2>
        <p className="mt-2 max-w-xl text-muted">Move the sliders to see what you keep each month after the plan and the {s.commissionPercent}% commission.</p>
        <div className="mt-8">
          <EarningsCalculator plans={calcPlans} commission={s.commissionPercent} />
        </div>
      </section>

      {/* ── Plans ───────────────────────────── */}
      <section id="plans" className="container-x scroll-mt-20 py-16">
        <p className="eyebrow">Plans</p>
        <h2 className="h-section mt-2">Pick how long you want to sell</h2>
        <p className="mt-2 text-muted">Every plan: {s.commissionPercent}% commission on each item sold, no setup fee.</p>
        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          {PLAN_ORDER.map((p) => {
            const plan = PLANS[p];
            const best = p === 'PRO';
            const perMonth = Math.round(s.prices[p] / Math.max(1, Math.round(plan.days / 30)));
            return (
              <div key={p} className={`card relative flex flex-col p-6 ${best ? 'glow-card border-accent/60 lg:-translate-y-2' : ''}`}>
                {best && <span className="badge absolute right-4 top-4 bg-accent text-white">Most advanced</span>}
                {p === 'STANDARD' && <span className="badge absolute right-4 top-4 bg-[#0F3B2C] text-success">Popular</span>}
                <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted">{plan.blurb}</p>
                <div className="mt-5 font-display text-4xl font-bold text-white">
                  ₦{s.prices[p].toLocaleString()}
                  <span className="ml-1 text-base font-medium text-muted">/ {plan.period}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{p === 'STARTER' ? 'Billed monthly' : `≈ ₦${perMonth.toLocaleString()} a month`}</p>
                <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex gap-2 text-soft">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link href="/signup?as=seller" className={`btn mt-6 ${best ? 'btn-primary' : 'btn-ghost'}`}>Get {plan.name}</Link>
              </div>
            );
          })}
        </div>

        <details className="card mt-6 overflow-hidden">
          <summary className="cursor-pointer list-none px-6 py-4 font-semibold text-white hover:bg-panel2">Compare every feature ↓</summary>
          <div className="table-wrap m-4 mt-0">
            <table className="data-table min-w-[560px]">
              <thead>
                <tr><th>Feature</th>{PLAN_ORDER.map((p) => <th key={p} className="text-center">{PLANS[p].name}</th>)}</tr>
              </thead>
              <tbody>
                {COMPARE.map((row) => (
                  <tr key={row.label}>
                    <td className="text-soft">{row.label}</td>
                    {row.plans.map((on, i) => (
                      <td key={i} className="text-center">
                        {on ? <Check className="mx-auto h-4 w-4 text-success" aria-label="Included" /> : <Minus className="mx-auto h-4 w-4 text-line2" aria-label="Not included" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      {/* ── Marketplace preview ─────────────── */}
      {products.length > 0 && (
        <section className="container-x py-12">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Marketplace</p>
              <h2 className="h-section mt-2">Selling right now</h2>
            </div>
            <Link href="/marketplace" className="text-sm font-semibold text-accent-text">See all →</Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {products.map((l) => (
              <ProductCard key={l.id} href={`/s/${l.store.slug}/p/${l.id}`} id={l.id} title={l.title} platform={l.platform} {...cardPrice(l)} imageAt={l.imageAt} categoryId={l.categoryId} stock={stockOf(l)} storeName={l.store.name} pro={l.store.plan === 'PRO'} verified={l.store.verified} level={l.store.level} />
            ))}
          </div>
        </section>
      )}

      {/* ── Flash deals ─────────────────────── */}
      <DealsStrip />

      {/* ── Leaderboard ─────────────────────── */}
      <TopSellers />

      {/* ── FAQ ─────────────────────────────── */}
      <OurPlatforms numbersUrl={s.numbersUrl} boostingUrl={s.boostingUrl} />

      <section id="faq" className="container-x scroll-mt-20 py-16">
        <p className="eyebrow">Questions</p>
        <h2 className="h-section mt-2">Good to know</h2>
        <div className="mt-8 grid gap-3 lg:grid-cols-2">
          {faqs.map(([q, a]) => (
            <details key={q} className="card group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-white">
                {q}
                <span aria-hidden="true" className="text-xl text-muted transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-sm text-soft">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ── Final call ──────────────────────── */}
      <section className="container-x pb-20">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-accent to-[#7C3AED] px-6 py-12 text-center sm:px-12">
          <div aria-hidden="true" className="auth-grid absolute inset-0 opacity-40" />
          <h2 className="relative font-display text-[clamp(28px,4vw,44px)] font-bold text-white">Open your store in minutes</h2>
          <p className="relative mx-auto mt-3 max-w-lg text-white/80">Sign up, pick a plan, add your logs. Your customers can be buying today.</p>
          <Link href="/signup?as=seller" className="btn relative mt-8 bg-white px-8 text-base text-[#1E1B4B] hover:bg-white/90">Start selling →</Link>
        </div>
      </section>
    </>
  );
}
