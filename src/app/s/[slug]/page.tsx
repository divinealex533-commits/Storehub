import Link from 'next/link';
import { cardPrice } from '@/lib/cardPrice';
import { stockOf } from '@/lib/stock';
import type { ReactNode } from 'react';
import { BadgeCheck, CreditCard, MessageCircle, PackageCheck, ShieldCheck, Sparkles, Star, Zap } from 'lucide-react';
import type { Prisma } from '@prisma/client';
import CategoryIcon from '@/components/CategoryIcon';
import ProductCard from '@/components/ProductCard';
import Stars from '@/components/Stars';
import { prisma } from '@/lib/db';
import { naira, timeAgo } from '@/lib/format';
import { telegramLink, whatsappLink } from '@/lib/settings';
import { loadStore } from '@/lib/storePage';
import { SORTS, storeTier, type SortKey } from '@/lib/storeTier';

export const dynamic = 'force-dynamic';

const NEW_DAYS = 7;

export default async function Storefront({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; cat?: string; sort?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null; // the layout shows "store closed"
  const tier = storeTier(store.plan);
  const plus = tier !== 'basic';
  const premium = tier === 'premium';
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const cat = plus ? sp.cat : undefined;
  const sort: SortKey = plus && sp.sort && sp.sort in SORTS ? (sp.sort as SortKey) : 'new';
  const filtered = Boolean(q || cat);
  const home = base || '/';

  const where: Prisma.ListingWhereInput = { storeId: store.id, active: true, hiddenByAdmin: false };
  const include = { category: true, _count: { select: { credentials: { where: { status: 'AVAILABLE' as const } }, orders: true } } };
  const [all, ratings, reviews, delivered, recentSales] = await Promise.all([
    prisma.listing.findMany({ where, orderBy: { createdAt: 'desc' }, include }),
    prisma.review.groupBy({ by: ['listingId'], where: { storeId: store.id, hidden: false }, _avg: { rating: true }, _count: true }),
    plus
      ? prisma.review.findMany({
          where: { storeId: store.id, hidden: false, rating: { gte: 4 }, comment: { not: '' } },
          orderBy: { createdAt: 'desc' },
          take: premium ? 6 : 3,
          include: { customer: { select: { name: true } }, listing: { select: { title: true } } },
        })
      : Promise.resolve([]),
    prisma.order.count({ where: { storeId: store.id } }),
    premium ? prisma.order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, take: 12, select: { id: true, createdAt: true, listing: { select: { title: true } } } }) : Promise.resolve([]),
  ]);

  // Sellers can hide sold-out products
  const visible = store.hideSoldOut ? all.filter((l) => stockOf(l) > 0) : all;
  const ratingOf = (id: string) => {
    const r = ratings.find((x) => x.listingId === id);
    return r ? { avg: r._avg.rating ?? 0, count: r._count } : undefined;
  };
  const reviewCount = ratings.reduce((a, r) => a + r._count, 0);
  const avgRating = reviewCount ? ratings.reduce((a, r) => a + (r._avg.rating ?? 0) * r._count, 0) / reviewCount : 0;
  const inStock = visible.reduce((a, l) => a + stockOf(l), 0);
  const cats = Array.from(new Map(visible.filter((l) => l.category).map((l) => [l.category!.id, l.category!])).values()).sort((a, b) => a.order - b.order);
  const catCount = (id: string) => visible.filter((l) => l.categoryId === id).length;
  const isNew = (d: Date) => Date.now() - d.getTime() < NEW_DAYS * 86_400_000;

  // The main grid: search, category and sort
  const needle = q?.toLowerCase();
  let shown = visible.filter((l) => (!cat || l.categoryId === cat) && (!needle || l.title.toLowerCase().includes(needle) || l.platform.toLowerCase().includes(needle)));
  shown = [...shown].sort((a, b) =>
    sort === 'price-asc' ? a.price - b.price : sort === 'price-desc' ? b.price - a.price : sort === 'popular' ? b._count.orders - a._count.orders : b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const bestSellers = premium ? [...visible].filter((l) => l._count.orders > 0).sort((a, b) => b._count.orders - a._count.orders).slice(0, 4) : [];
  const newArrivals = plus ? visible.filter((l) => stockOf(l) > 0).slice(0, 8) : [];

  const card = (l: (typeof visible)[number], extra: { rank?: number } = {}) => (
    <ProductCard
      key={`${l.id}-${extra.rank ?? ''}`}
      href={`${base}/p/${l.id}`}
      id={l.id}
      title={l.title}
      platform={l.platform}
      {...cardPrice(l)}
      imageAt={l.imageAt}
      categoryId={l.categoryId}
      stock={stockOf(l)}
      accent={premium ? store.accentColor : undefined}
      rating={ratingOf(l.id)}
      tag={plus && isNew(l.createdAt) ? 'New' : undefined}
      rank={extra.rank}
      sold={plus ? l._count.orders : undefined}
    />
  );
  const link = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, cat, sort: sort === 'new' ? undefined : sort, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `${home}${s ? `?${s}` : ''}#shop`;
  };
  const pill = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium transition ${on ? 'bg-store border-transparent text-white' : 'border-line2 text-soft hover:text-white'}`;
  const wa = whatsappLink(store.whatsapp, `Hello ${store.name}`);
  const tg = telegramLink(store.telegram);

  const stats = [
    { label: 'Products', value: visible.length.toLocaleString() },
    { label: 'In stock', value: inStock.toLocaleString() },
    // A real count once there are enough orders to mean something; until then a true promise instead of "0"
    delivered >= 10 ? { label: 'Orders delivered', value: delivered.toLocaleString() } : { label: 'Instant delivery', value: '⚡ 24/7' },
    { label: 'Rating', value: reviewCount ? `${avgRating.toFixed(1)}★` : 'New' },
  ];

  /* ───────── Shop controls (search, categories, sort) ───────── */
  const controls = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <form role="search" action={home} className="flex w-full gap-2 sm:w-auto sm:min-w-[280px] sm:max-w-md sm:flex-1">
          {cat && <input type="hidden" name="cat" value={cat} />}
          {sort !== 'new' && <input type="hidden" name="sort" value={sort} />}
          <label htmlFor="store-q" className="sr-only">Search products</label>
          <input id="store-q" name="q" defaultValue={q} placeholder="Search products…" className="input" />
          <button className="btn btn-primary shrink-0">Search</button>
        </form>
        {plus && (
          <form action={home} className="flex items-center gap-2">
            {q && <input type="hidden" name="q" value={q} />}
            {cat && <input type="hidden" name="cat" value={cat} />}
            <label htmlFor="store-sort" className="text-sm text-muted">Sort</label>
            <select id="store-sort" name="sort" defaultValue={sort} className="input w-auto py-2 text-sm">
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="btn btn-ghost btn-sm">Go</button>
          </form>
        )}
      </div>
      {plus && cats.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <Link href={link({ cat: undefined })} className={pill(!cat)}>All</Link>
          {cats.map((c) => (
            <Link key={c.id} href={link({ cat: c.id })} className={pill(cat === c.id)}>
              <CategoryIcon id={c.id} iconAt={c.iconAt} emoji={c.emoji} size={18} className="mr-1.5 align-[-3px]" />
              {c.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  const grid = (
    <section id="shop" className="scroll-mt-24 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-white">{filtered ? `${shown.length} result${shown.length === 1 ? '' : 's'}` : plus ? 'All products' : 'Products'}</h2>
        {filtered && <Link href={`${home}#shop`} className="text-sm font-semibold text-accent-text">Clear filters</Link>}
      </div>
      {controls}
      {shown.length ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{shown.map((l) => card(l))}</div>
      ) : (
        <p className="card p-10 text-center text-muted">{filtered ? 'No products match. Try another search.' : 'No products yet. Check back soon.'}</p>
      )}
    </section>
  );

  const trust = [
    { icon: Zap, title: 'Instant delivery', text: 'Your logs appear in your account the second you pay.' },
    { icon: CreditCard, title: 'Secure checkout', text: 'Pay with Flutterwave or Paystack. Cards, transfer, USSD.' },
    { icon: ShieldCheck, title: 'Buyer protection', text: 'Log not working? Report it and get a replacement or refund.' },
  ];

  const contact = (
    <section id="help" className="card scroll-mt-24 flex flex-wrap items-center justify-between gap-4 p-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Need help?</h2>
        <p className="mt-1 text-sm text-muted">Questions before you buy, or about an order? Message {store.name}.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn bg-[#25D366] text-white hover:opacity-90"><MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp</a>}
        {tg && <a href={tg} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">Telegram</a>}
        <Link href={`${base}/account?tab=help`} className="btn btn-ghost">Help centre</Link>
      </div>
    </section>
  );

  /* ═════════════ Monthly: clean, simple shop ═════════════ */
  if (tier === 'basic') {
    return (
      <div className="container-x space-y-10 py-8">
        <section className="card relative overflow-hidden p-6 sm:p-8">
          <div aria-hidden="true" className="store-glow absolute inset-0 opacity-60" />
          <div className="relative flex flex-wrap items-start gap-5 sm:items-center">
            <span aria-hidden="true" className="bg-store flex h-16 w-16 items-center justify-center rounded-2xl font-display text-3xl font-bold text-white">{store.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">{store.name}</h1>
              {store.bio && <p className="mt-1 max-w-2xl text-soft">{store.bio}</p>}
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="badge bg-white/10 px-3 py-1.5 text-white">⚡ Instant delivery</span>
                <span className="badge bg-white/10 px-3 py-1.5 text-white">🔒 Secure checkout</span>
                <span className="badge bg-white/10 px-3 py-1.5 text-white">📦 {visible.length} products · {inStock.toLocaleString()} in stock</span>
              </div>
            </div>
          </div>
        </section>
        {grid}
        <section className="grid gap-4 sm:grid-cols-3">
          {trust.map((t) => (
            <div key={t.title} className="card p-5">
              <t.icon className="text-store h-6 w-6" aria-hidden="true" />
              <h3 className="mt-3 font-semibold text-white">{t.title}</h3>
              <p className="mt-1 text-sm text-muted">{t.text}</p>
            </div>
          ))}
        </section>
        {contact}
      </div>
    );
  }

  /* ═════════════ 3 Months & Yearly ═════════════ */
  const faqs: [string, string][] = [
    ['How fast do I get my logs?', 'Instantly. As soon as your payment is confirmed, the login details appear in My account → My orders.'],
    ['How do I pay?', f.wallet ? 'Pay online with Flutterwave or Paystack, or top up your wallet once and buy in one tap.' : 'Pay online with Flutterwave or Paystack: card, bank transfer or USSD.'],
    ['What if a log doesn’t work?', 'Report it from My orders. The seller replaces it or refunds you, and the site admin steps in if needed.'],
    ['Is my payment safe?', 'Yes. Payments are handled by Flutterwave and Paystack. Your card details never touch this store.'],
  ];

  return (
    <div className="space-y-12 pb-12">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line/60">
        {!premium && <div aria-hidden="true" className="store-glow absolute inset-0" />}
        <div className="container-x relative py-12 sm:py-20">
          <div className={premium ? 'grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]' : ''}>
            <div>
              {premium && (
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white">
                  <BadgeCheck className="text-store h-4 w-4" aria-hidden="true" /> Verified premium store
                </span>
              )}
              <h1 className={`mt-4 font-display font-bold leading-[1.05] text-white ${premium ? 'text-[clamp(36px,6vw,68px)]' : 'text-[clamp(32px,5vw,54px)]'}`}>
                {premium && store.tagline ? store.tagline : <>Welcome to <span className="text-store">{store.name}</span></>}
              </h1>
              {store.bio && <p className="mt-4 max-w-xl text-lg text-soft">{store.bio}</p>}
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={`${home}#shop`} className="btn btn-primary px-6">Shop now →</Link>
                {f.wallet && <Link href={`${base}/account?tab=wallet`} className="btn btn-ghost">👛 Top up wallet</Link>}
              </div>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-soft">
                <span className="flex items-center gap-1.5"><Zap className="text-store h-4 w-4" aria-hidden="true" />Instant delivery</span>
                <span className="flex items-center gap-1.5"><ShieldCheck className="text-store h-4 w-4" aria-hidden="true" />Buyer protection</span>
                <span className="flex items-center gap-1.5"><CreditCard className="text-store h-4 w-4" aria-hidden="true" />Flutterwave & Paystack</span>
              </div>
            </div>
            {premium && (
              <div className="grid grid-cols-2 gap-3">
                {stats.map((s) => (
                  <div key={s.label} className="card p-5">
                    <div className="font-display text-3xl font-bold text-white">{s.value}</div>
                    <div className="mt-1 text-sm text-muted">{s.label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {!premium && (
            <div className="mt-10 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label} className="rounded-2xl border border-line bg-panel/60 px-4 py-3">
                  <div className="font-display text-2xl font-bold text-white">{s.value}</div>
                  <div className="text-xs text-muted">{s.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Yearly: live sales ticker */}
      {premium && recentSales.length > 0 && (
        <section aria-label="Recent sales" className="fade-x -mt-8 overflow-hidden border-b border-white/10 py-3">
          <div className="flex w-max animate-marquee gap-8 text-sm">
            {[...recentSales, ...recentSales].map((o, i) => (
              <span key={`${o.id}-${i}`} className="flex items-center gap-2 whitespace-nowrap text-soft">
                <span className="store-ticker-dot bg-store h-2 w-2 rounded-full" aria-hidden="true" />
                Someone bought <b className="font-semibold text-white">{o.listing.title}</b> · {timeAgo(o.createdAt)}
              </span>
            ))}
          </div>
        </section>
      )}

      <div className="container-x space-y-14">
        {/* Yearly: category tiles */}
        {premium && cats.length > 1 && !filtered && (
          <section id="categories" className="scroll-mt-24">
            <SectionTitle eyebrow="Browse" title="Shop by category" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {cats.map((c) => (
                <Link key={c.id} href={link({ cat: c.id, q: undefined })} className="card group flex flex-col items-center gap-3 p-5 text-center transition hover:-translate-y-0.5">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.06] text-3xl transition group-hover:scale-110">
                    <CategoryIcon id={c.id} iconAt={c.iconAt} emoji={c.emoji || '📦'} size={36} />
                  </span>
                  <span className="font-semibold text-white">{c.name}</span>
                  <span className="text-xs text-muted">{catCount(c.id)} product{catCount(c.id) === 1 ? '' : 's'}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Yearly: best sellers */}
        {bestSellers.length > 0 && !filtered && (
          <section>
            <SectionTitle eyebrow="🔥 Trending" title="Best sellers" />
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{bestSellers.map((l, i) => card(l, { rank: i + 1 }))}</div>
          </section>
        )}

        {/* New arrivals */}
        {newArrivals.length > 2 && !filtered && (
          <section>
            <SectionTitle eyebrow="Just in" title="New arrivals" action={<Link href={link({ sort: 'new' })} className="text-sm font-semibold text-accent-text">See all →</Link>} />
            <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2">
              {newArrivals.map((l) => <div key={l.id} className="w-[220px] shrink-0 snap-start sm:w-[250px]">{card(l)}</div>)}
            </div>
          </section>
        )}

        {grid}

        {/* Wallet & referral band */}
        {(f.wallet || (f.referrals && store.referralPercent > 0)) && (
          <section className="relative overflow-hidden rounded-3xl p-8 sm:p-10" style={{ background: 'linear-gradient(135deg, var(--sa), color-mix(in srgb, var(--sa) 45%, #0B1020))' }}>
            <div aria-hidden="true" className="auth-grid absolute inset-0 opacity-25" />
            <div className="relative grid gap-6 md:grid-cols-2">
              {f.wallet && (
                <div>
                  <Sparkles className="h-7 w-7 text-white" aria-hidden="true" />
                  <h2 className="mt-3 font-display text-2xl font-bold text-white">Top up once, buy in one tap</h2>
                  <p className="mt-1 text-white/80">Add money to your wallet and checkout instantly, any time.</p>
                  <Link href={`${base}/account?tab=wallet`} className="btn mt-4 bg-white text-[#1E1B4B] hover:bg-white/90">Top up wallet</Link>
                </div>
              )}
              {f.referrals && store.referralPercent > 0 && (
                <div>
                  <span className="emoji text-3xl" aria-hidden="true">🎁</span>
                  <h2 className="mt-3 font-display text-2xl font-bold text-white">Invite friends, earn {store.referralPercent}%</h2>
                  <p className="mt-1 text-white/80">Get {store.referralPercent}% of your friend’s first top-up{store.referralMinDeposit ? ` (${naira(store.referralMinDeposit)}+)` : ''}, straight into your wallet.</p>
                  <Link href={`${base}/account?tab=referrals`} className="btn mt-4 border border-white/40 text-white hover:bg-white/10">Get my link</Link>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Reviews */}
        <section id="reviews" className="scroll-mt-24">
          <SectionTitle
            eyebrow="Reviews"
            title={reviewCount ? `Rated ${avgRating.toFixed(1)} out of 5` : 'What buyers say'}
            action={reviewCount ? <span className="text-sm text-muted">{reviewCount.toLocaleString()} review{reviewCount === 1 ? '' : 's'}</span> : undefined}
          />
          {reviews.length ? (
            <div className={`grid gap-4 ${premium ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-3'}`}>
              {reviews.map((r) => (
                <figure key={r.id} className="card flex flex-col gap-3 p-5">
                  <Stars value={r.rating} />
                  <blockquote className="flex-1 text-soft">“{r.comment}”</blockquote>
                  <figcaption className="text-xs text-muted">
                    <b className="text-white">{r.customer.name.split(' ')[0]}</b> · bought {r.listing.title}
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p className="card flex items-center gap-3 p-6 text-muted"><Star className="text-store h-5 w-5" aria-hidden="true" /> No reviews yet. Buy something and be the first to rate it.</p>
          )}
        </section>

        {/* Why buy here */}
        <section className="grid gap-4 sm:grid-cols-3">
          {[...trust].map((t) => (
            <div key={t.title} className="card p-6">
              <span className="bg-store flex h-11 w-11 items-center justify-center rounded-xl text-white"><t.icon className="h-5 w-5" aria-hidden="true" /></span>
              <h3 className="mt-4 font-semibold text-white">{t.title}</h3>
              <p className="mt-1 text-sm text-muted">{t.text}</p>
            </div>
          ))}
        </section>

        {/* FAQ */}
        <section>
          <SectionTitle eyebrow="Questions" title="Good to know" />
          <div className="grid gap-3 md:grid-cols-2">
            {faqs.map(([qq, a]) => (
              <details key={qq} className="card group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-white">
                  {qq}
                  <span aria-hidden="true" className="text-xl text-muted transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm text-soft">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {contact}

        {premium && delivered > 0 && (
          <p className="flex items-center justify-center gap-2 text-sm text-muted">
            <PackageCheck className="text-store h-4 w-4" aria-hidden="true" /> {delivered.toLocaleString()} orders delivered by {store.name}
          </p>
        )}
      </div>
    </div>
  );
}

function SectionTitle({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-store text-xs font-bold uppercase tracking-[0.18em]">{eyebrow}</p>
        <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}
