import Link from 'next/link';
import { Check } from 'lucide-react';
import { prisma } from '@/lib/db';
import { listingCardInclude, publicListingWhere } from '@/lib/marketplace';
import { PLAN_ORDER, PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import ProductCard from '@/components/ProductCard';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const s = await getSettings();
  const [products, storeCount] = await Promise.all([
    prisma.listing.findMany({
      where: publicListingWhere(),
      include: listingCardInclude,
      orderBy: [{ store: { featured: 'desc' } }, { createdAt: 'desc' }],
      take: 8,
    }),
    prisma.store.count({ where: { activeUntil: { gt: new Date() }, suspended: false } }),
  ]);

  return (
    <>
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="auth-glow absolute inset-0" />
        <div className="container-x relative py-16 sm:py-24">
          <p className="eyebrow">For sellers</p>
          <h1 className="mt-3 max-w-3xl font-display text-[clamp(36px,6vw,64px)] font-bold leading-[1.05] text-white">
            Your own logs store, <span className="text-gradient">ready today.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-soft">{s.tagline} Get a store with its own dashboard, logs pool and customers, list on the {s.name} marketplace, and chat with other sellers.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn btn-primary">Open your store</Link>
            <Link href="/marketplace" className="btn btn-ghost">Browse the marketplace</Link>
          </div>
          <p className="mt-6 text-sm text-muted">{storeCount.toLocaleString()} store{storeCount === 1 ? '' : 's'} selling right now</p>
        </div>
      </section>

      <section className="container-x py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ['1', 'Sign up & pick a plan', 'Pay by bank transfer and upload your receipt. Your store opens as soon as it’s approved.'],
            ['2', 'Add your products & logs', 'Create products with categories, then add logins one by one or paste hundreds at once.'],
            ['3', 'Sell on your own store', 'Use our link or your own domain. Customers buy, you get paid, and logs are delivered automatically.'],
          ].map(([n, t, d]) => (
            <div key={n} className="card p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/20 font-display text-lg font-bold text-accent-text">{n}</div>
              <h2 className="mt-4 font-semibold text-white">{t}</h2>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="plans" className="container-x scroll-mt-20 py-12">
        <p className="eyebrow">Plans</p>
        <h2 className="h-section mt-2">Pick how long you want to sell</h2>
        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          {PLAN_ORDER.map((p) => {
            const plan = PLANS[p];
            const best = p === 'PRO';
            return (
              <div key={p} className={`card relative flex flex-col p-6 ${best ? 'glow-card border-accent/60' : ''}`}>
                {best && <span className="badge absolute right-4 top-4 bg-accent text-white">Most advanced</span>}
                <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted">{plan.blurb}</p>
                <div className="mt-5 font-display text-4xl font-bold text-white">
                  ₦{s.prices[p].toLocaleString()}
                  <span className="ml-1 text-base font-medium text-muted">/ {plan.period}</span>
                </div>
                <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex gap-2 text-soft">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs text-muted">+ {s.commissionPercent}% commission on each item you sell</p>
                <Link href="/signup" className={`btn mt-4 ${best ? 'btn-primary' : 'btn-ghost'}`}>Get {plan.name}</Link>
              </div>
            );
          })}
        </div>
      </section>

      {products.length > 0 && (
        <section className="container-x py-12">
          <div className="flex items-end justify-between gap-3">
            <h2 className="h-section">On the marketplace</h2>
            <Link href="/marketplace" className="text-sm font-semibold text-accent-text">See all →</Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {products.map((l) => (
              <ProductCard
                key={l.id}
                href={`/s/${l.store.slug}/p/${l.id}`}
                id={l.id}
                title={l.title}
                platform={l.platform}
                price={l.price}
                imageAt={l.imageAt}
                stock={l._count.credentials}
                storeName={l.store.name}
                pro={l.store.plan === 'PRO'}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
