import Link from 'next/link';
import { cardPrice } from '@/lib/cardPrice';
import { headers } from 'next/headers';
import { prisma } from '@/lib/db';
import { requireCustomer } from '@/lib/customerAuth';
import { formatDate, naira, signedNaira, timeAgo } from '@/lib/format';
import { availableProviders, PROVIDER_NAME } from '@/lib/payments';
import { loadStore } from '@/lib/storePage';
import { getSettings, telegramLink, whatsappLink } from '@/lib/settings';
import { customerLogout, reportStore, revokeApiKey, startTopup } from '@/app/actions/customer';
import ActionForm from '@/components/ActionForm';
import ApiKeyForm from '@/components/ApiKeyForm';
import CopyButton from '@/components/CopyButton';
import CredentialsBox from '@/components/CredentialsBox';
import { orderRef } from '@/components/OrderView';
import { credentialLine } from '@/lib/credentialLine';
import { walletMembers } from '@/lib/wallet';
import { removeSaved } from '@/app/actions/wishlist';
import ListingThumb from '@/components/ListingThumb';
import NumbersBanner from '@/components/NumbersBanner';
import PushToggle from '@/components/PushToggle';
import PayMethods from '@/components/PayMethods';
import ProductCard from '@/components/ProductCard';
import { stockOf } from '@/lib/stock';
import StoreFields from '@/components/StoreFields';
import SubmitButton from '@/components/SubmitButton';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import Tabs from '@/components/ui/Tabs';

export const metadata = { title: 'My account' };
export const dynamic = 'force-dynamic';

const CHECKOUT_STATUS = {
  AWAITING_PAYMENT: ['Waiting for payment', 'bg-[#3D2E0A] text-warn'],
  COMPLETED: ['Paid', 'bg-[#0F3B2C] text-success'],
  REFUNDED: ['Refunded to wallet', 'bg-[#10294A] text-[#7DB8FF]'],
  EXPIRED: ['Ended', 'bg-line text-soft'],
} as const;

/** Buyer levels by total spent here (naira) */
const LEVELS = [
  { name: 'Bronze', min: 0, color: '#CD7F32', icon: '🥉' },
  { name: 'Silver', min: 20_000, color: '#C0C0C0', icon: '🥈' },
  { name: 'Gold', min: 100_000, color: '#F5B301', icon: '🥇' },
  { name: 'Platinum', min: 500_000, color: '#7DD3FC', icon: '💎' },
];

const PAY_STATUS = { PENDING: ['Pending', 'bg-[#3D2E0A] text-warn'], SUCCESS: ['Successful', 'bg-[#0F3B2C] text-success'], FAILED: ['Failed', 'bg-[#3A1520] text-danger'] } as const;

export default async function AccountPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ bought?: string; payment?: string; tab?: string; q?: string }> }) {
  const { store, base, f } = await loadStore(params);
  if (!f.live) return null;
  const customer = await requireCustomer(store.id, base, `${base}/account`);
  const sp = await searchParams;
  const q = sp.q?.trim();

  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'orders', label: 'My orders' },
    ...(f.wallet || customer.balance > 0 ? [{ key: 'wallet', label: 'Wallet' }] : []),
    { key: 'history', label: 'Payments' },
    { key: 'saved', label: '❤️ Saved' },
    ...(f.referrals && store.referralPercent > 0 ? [{ key: 'referrals', label: 'Refer & earn' }] : []),
    ...(f.api ? [{ key: 'api', label: 'API' }] : []),
    { key: 'help', label: 'Help' },
  ];
  const tab = tabs.some((t) => t.key === sp.tab) ? sp.tab! : 'overview';
  const href = (k: string) => `${base}/account${k === 'overview' ? '' : `?tab=${k}`}`;

  const { numbersUrl } = await getSettings();
  // On a seller's own domain the marketplace lives on the main site.
  const mainSite = base ? '' : (process.env.SITE_URL ?? 'https://resellersmarketplace.store');
  const marketplaceUrl = `${mainSite}/marketplace`;
  // "Become a seller" only in the site's own (admin's) store, never inside another seller's shop
  const ownStore = (await prisma.user.findUnique({ where: { id: store.ownerId }, select: { role: true } }))?.role === 'ADMIN';
  const [orderCount, spent, lastOrder, waiting, recent, myOrders6m] = await Promise.all([
    prisma.order.count({ where: { customerId: customer.id } }),
    prisma.order.aggregate({ where: { customerId: customer.id }, _sum: { amount: true } }),
    prisma.order.findFirst({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.checkout.findMany({ where: { customerId: customer.id, status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } }, select: { reference: true, amount: true, quantity: true, listing: { select: { title: true } } } }),
    tab === 'overview' ? prisma.order.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' }, take: 4, include: { listing: { select: { id: true, title: true, platform: true, imageAt: true } } } }) : Promise.resolve([]),
    tab === 'overview'
      ? prisma.order.findMany({ where: { customerId: customer.id, createdAt: { gte: new Date(Date.now() - 183 * 86_400_000) } }, select: { amount: true, createdAt: true, listing: { select: { platform: true } } } })
      : Promise.resolve([]),
  ]);

  // Buyer level and progress to the next one
  const spentNaira = (spent._sum.amount ?? 0) / 100;
  const levelIdx = LEVELS.reduce((a, l, i) => (spentNaira >= l.min ? i : a), 0);
  const level = LEVELS[levelIdx]!;
  const nextLevel = LEVELS[levelIdx + 1];
  const levelPct = nextLevel ? Math.min(100, ((spentNaira - level.min) / (nextLevel.min - level.min)) * 100) : 100;

  // Spending per month (last 6 months)
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    return { key, label: d.toLocaleString('en-NG', { month: 'short', timeZone: 'UTC' }), total: myOrders6m.filter((o) => o.createdAt.toISOString().slice(0, 7) === key).reduce((a, o) => a + o.amount, 0) };
  });
  const maxMonth = Math.max(1, ...months.map((m) => m.total));

  // Picked for you: in-stock products from the platforms they buy, else the newest
  const likes = [...new Set(myOrders6m.map((o) => o.listing.platform))];
  const picks =
    tab === 'overview'
      ? (
          await prisma.listing.findMany({
            where: { storeId: store.id, active: true, hiddenByAdmin: false },
            orderBy: { createdAt: 'desc' },
            take: 40,
            include: { _count: { select: { credentials: { where: { status: 'AVAILABLE' } }, orders: true } } },
          })
        )
          .filter((l) => stockOf(l) > 0)
          .sort((a, b) => Number(likes.includes(b.platform)) - Number(likes.includes(a.platform)) || b._count.orders - a._count.orders)
          .slice(0, 4)
      : [];

  const flash = (
    <>
      {sp.bought && <p className="alert-ok">Purchase complete. Your logs are in My orders.</p>}
      {sp.payment === 'success' && <p className="alert-ok">Payment received. Your wallet has been topped up.</p>}
      {sp.payment === 'failed' && <p className="alert-error">The payment didn’t go through. Nothing was charged.</p>}
      {sp.payment === 'pending' && <p className="rounded-xl bg-[#3D2E0A] px-4 py-3 text-sm text-warn">We’re waiting for your payment to be confirmed. Refresh in a minute.</p>}
      {waiting.map((w) => (
        <div key={w.reference} className="card flex flex-wrap items-center gap-3 border-warn/40 px-4 py-3">
          <span className="emoji text-xl" aria-hidden="true">⏳</span>
          <p className="min-w-0 flex-1 text-sm text-soft">{w.quantity} × {w.listing.title} is waiting for payment ({naira(w.amount)}).</p>
          <Link href={`${base}/checkout/${w.reference}`} className="btn btn-primary btn-sm">Pay now</Link>
        </div>
      ))}
    </>
  );

  return (
    <div className="container-x space-y-6 py-8">
      {/* Header */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#1B1747] via-panel to-panel p-6 sm:p-8">
        <div aria-hidden="true" className="hero-blob absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/30" style={f.theme ? { background: `${store.accentColor}55` } : undefined} />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <Avatar name={customer.name} size={56} />
            <div>
              <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Hi, {customer.name.split(' ')[0]}</h1>
              <p className="text-sm text-muted">{customer.email} · customer since {formatDate(customer.createdAt)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={marketplaceUrl} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110">
                  <span className="emoji" aria-hidden="true">🛒</span> Shop the marketplace
                </a>
                {ownStore && (
                  <a href={`${mainSite}/signup?as=seller&name=${encodeURIComponent(customer.name)}&email=${encodeURIComponent(customer.email)}`} className="glow-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white">
                    <span className="emoji" aria-hidden="true">🚀</span> Become a seller
                  </a>
                )}
              </div>
              {ownStore && <p className="mt-2 text-xs text-muted">Open your own store, sell logs and earn. Takes 2 minutes.</p>}
            </div>
          </div>
          <div className="flex gap-6 text-right">
            {(f.wallet || customer.balance > 0) && (
              <div>
                <div className="text-xs text-muted">Wallet</div>
                <div className="text-store font-display text-2xl font-bold text-white">{naira(customer.balance)}</div>
              </div>
            )}
            <div>
              <div className="text-xs text-muted">Orders</div>
              <div className="font-display text-2xl font-bold text-white">{orderCount}</div>
            </div>
            <div className="hidden sm:block">
              <div className="text-xs text-muted">Spent</div>
              <div className="font-display text-2xl font-bold text-white">{naira(spent._sum.amount ?? 0)}</div>
            </div>
          </div>
        </div>
      </section>

      <Tabs tabs={tabs.map((t) => ({ ...t, href: href(t.key), badge: t.key === 'history' ? waiting.length || undefined : undefined }))} active={tab} />
      {flash}

      {tab === 'overview' && (
        <>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { icon: '🛒', label: 'Marketplace', href: marketplaceUrl },
              { icon: '🛍️', label: 'Shop products', href: base || '/' },
              { icon: '🔑', label: 'My logs', href: href('orders') },
              ...(f.wallet ? [{ icon: '👛', label: 'Top up wallet', href: href('wallet') }] : [{ icon: '🧾', label: 'Payments', href: href('history') }]),
              { icon: '💬', label: 'Get help', href: href('help') },
            ].map((a) => (
              <Link key={a.label} href={a.href} className="card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-line2">
                <span className="emoji flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.06] text-2xl" aria-hidden="true">{a.icon}</span>
                <span className="font-semibold text-white">{a.label}</span>
              </Link>
            ))}
          </div>
          <NumbersBanner url={numbersUrl} />
          <PushToggle api="/api/push/customer" extra={{ storeId: store.id, base }} what="Know the moment your order is ready, your wallet is topped up, or sold-out accounts are back in stock." />
          <form action={customerLogout} className="flex justify-center pt-2">
            <StoreFields storeId={store.id} base={base} />
            <button className="btn btn-ghost btn-sm text-danger">Log out</button>
          </form>
          <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
            <section className="card relative overflow-hidden p-6">
              <div aria-hidden="true" className="absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-20 blur-2xl" style={{ background: level.color }} />
              <div className="relative">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Buyer level</p>
                <div className="mt-2 flex items-center gap-3">
                  <span className="emoji text-4xl" aria-hidden="true">{level.icon}</span>
                  <div>
                    <div className="font-display text-2xl font-bold" style={{ color: level.color }}>{level.name}</div>
                    <div className="text-sm text-muted">{naira(spent._sum.amount ?? 0)} spent · {orderCount} order{orderCount === 1 ? '' : 's'}</div>
                  </div>
                </div>
                {nextLevel ? (
                  <>
                    <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(levelPct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progress to ${nextLevel.name}`}>
                      <div className="h-full rounded-full" style={{ width: `${levelPct}%`, background: `linear-gradient(90deg, ${level.color}, ${nextLevel.color})` }} />
                    </div>
                    <p className="mt-2 text-xs text-muted">₦{Math.max(0, nextLevel.min - spentNaira).toLocaleString()} more to reach {nextLevel.icon} {nextLevel.name}</p>
                  </>
                ) : (
                  <p className="mt-5 text-sm text-soft">Top level reached. Thank you for being a loyal buyer! 💙</p>
                )}
              </div>
            </section>
            <section className="card p-6">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-semibold text-white">Your spending</h2>
                <span className="text-xs text-muted">last 6 months</span>
              </div>
              <div className="mt-5 flex h-32 items-end gap-3" role="img" aria-label="Spending per month for the last 6 months">
                {months.map((m) => (
                  <div key={m.key} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="text-[10px] text-muted">{m.total ? `₦${Math.round(m.total / 100).toLocaleString()}` : ''}</span>
                    <div className="bg-store w-full rounded-t-lg bg-accent" style={{ height: `${Math.max(4, (m.total / maxMonth) * 90)}px`, opacity: m.total ? 1 : 0.25 }} />
                    <span className="text-xs text-muted">{m.label}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {picks.length > 0 && (
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Picked for you</h2>
                <Link href={base || '/'} className="text-sm font-semibold text-accent-text">Shop all →</Link>
              </div>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {picks.map((l) => (
                  <ProductCard key={l.id} href={`${base}/p/${l.id}`} id={l.id} title={l.title} platform={l.platform} {...cardPrice(l)} imageAt={l.imageAt} categoryId={l.categoryId} stock={stockOf(l)} sold={l._count.orders} accent={f.theme ? store.accentColor : undefined} />
                ))}
              </div>
            </section>
          )}

          <section className="card p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Recent orders</h2>
              <Link href={href('orders')} className="text-sm font-semibold text-accent-text">All orders →</Link>
            </div>
            {recent.length ? (
              <ul className="divide-y divide-line">
                {recent.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 py-3">
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg"><ListingThumb id={o.listing.id} imageAt={o.listing.imageAt} platform={o.listing.platform} className="text-sm" /></div>
                    <div className="min-w-0 flex-1"><div className="truncate font-medium text-white">{o.listing.title}</div><div className="text-xs text-muted">{timeAgo(o.createdAt)}</div></div>
                    <span className="text-sm font-semibold text-white">{naira(o.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon="🛍️" title="No orders yet" text="Find something you like and your logs will show up here." action={{ href: base || '/', label: 'Browse products' }} />
            )}
            {lastOrder && <p className="mt-3 text-xs text-muted">Last order {timeAgo(lastOrder.createdAt)}</p>}
          </section>
        </>
      )}

      {tab === 'orders' && <OrdersTab customerId={customer.id} storeId={store.id} base={base} q={q} />}
      {tab === 'wallet' && (f.wallet || customer.balance > 0) && <WalletTab customerId={customer.id} balance={customer.balance} storeId={store.id} base={base} canTopUp={f.wallet} />}
      {tab === 'history' && <HistoryTab customerId={customer.id} base={base} />}
      {tab === 'saved' && <SavedTab customerId={customer.id} storeId={store.id} base={base} />}
      {tab === 'referrals' && <ReferralsTab customer={customer} store={store} base={base} />}

      {tab === 'api' && f.api && (
        <section className="card space-y-4 p-6">
          <div>
            <h2 className="text-lg font-semibold text-white">API for resellers</h2>
            <p className="mt-1 text-sm text-muted">Connect your own website. Send your key as <code className="font-mono">Authorization: Bearer …</code> to <code className="font-mono">/api/store/v1/products</code>, <code className="font-mono">/balance</code> and <code className="font-mono">/orders</code>. Orders are paid from your wallet.</p>
          </div>
          <ApiKeyForm storeId={store.id} base={base} />
          <ApiKeys customerId={customer.id} storeId={store.id} base={base} />
        </section>
      )}

      {tab === 'help' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="card p-6">
            <h2 className="text-lg font-semibold text-white">Contact {store.name}</h2>
            <p className="mt-1 text-sm text-muted">Questions about an order? Message the seller directly.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {whatsappLink(store.whatsapp, `Hello ${store.name}, I'm ${customer.name} (${customer.email}).`) && (
                <a href={whatsappLink(store.whatsapp, `Hello ${store.name}, I'm ${customer.name} (${customer.email}).`)!} target="_blank" rel="noopener noreferrer" className="btn bg-whatsapp text-white hover:opacity-90">WhatsApp</a>
              )}
              {telegramLink(store.telegram) && <a href={telegramLink(store.telegram)!} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">Telegram</a>}
              {!store.whatsapp && !store.telegram && <p className="text-sm text-muted">The seller hasn’t added contact details yet.</p>}
            </div>
          </section>
          <section id="report" className="card p-6">
            <h2 className="text-lg font-semibold text-white">Report this store</h2>
            <p className="mt-1 text-sm text-muted">Bad logs, no reply, scam? Tell the site admin. Stores with too many reports are paused.</p>
            <ActionForm action={reportStore} submit="Send report" pendingText="Sending…" className="mt-4 space-y-3" buttonClass="btn btn-danger" resetOnOk>
              <StoreFields storeId={store.id} base={base} />
              <select name="reason" required aria-label="Reason" className="input">
                <option value="Logs didn't work">Logs didn’t work</option>
                <option value="Wrong item">Wrong item</option>
                <option value="Seller not responding">Seller not responding</option>
                <option value="Scam / fraud">Scam / fraud</option>
                <option value="Other">Other</option>
              </select>
              <textarea name="details" rows={3} maxLength={1000} placeholder="What happened? Include the product and date." className="input" />
            </ActionForm>
          </section>
        </div>
      )}
    </div>
  );
}

async function OrdersTab({ customerId, storeId, base, q }: { customerId: string; storeId: string; base: string; q?: string }) {
  const orders = await prisma.order.findMany({
    where: { customerId, ...(q ? { OR: [{ listing: { title: { contains: q, mode: 'insensitive' } } }, { credential: { login: { contains: q, mode: 'insensitive' } } }] } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      listing: { select: { id: true, title: true, platform: true, imageAt: true, categoryId: true } },
      credential: { select: { login: true, secretEnc: true } },
      problem: { include: { replacement: { select: { login: true, secretEnc: true } } } },
    },
  });
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form role="search" className="w-full max-w-md sm:w-auto sm:flex-1">
          <input type="hidden" name="tab" value="orders" />
          <label htmlFor="oq" className="sr-only">Search my orders</label>
          <input id="oq" name="q" defaultValue={q} placeholder="Search product or login…" className="input" />
        </form>
        {orders.length > 0 && (
          <a href={`${base}/account/export`} className="btn btn-ghost" download>
            ⬇ Download all my logs (.txt)
          </a>
        )}
      </div>
      {orders.length > 0 && <p className="text-xs text-muted">{orders.length} log{orders.length === 1 ? '' : 's'} · keep a copy somewhere safe and change passwords where you can.</p>}
      {orders.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {orders.map((o) => {
            const replaced = o.problem?.replacement;
            const refunded = o.problem?.status === 'REFUNDED';
            const lines = refunded
              ? []
              : [
                  ...(replaced ? [credentialLine(replaced.login, replaced.secretEnc, 'New (replacement)')] : []),
                  credentialLine(o.credential.login, o.credential.secretEnc, replaced ? 'Original' : undefined),
                ];
            return (
              <article key={o.id} className="card overflow-hidden">
                <Link href={`${base}/account/orders/${o.id}`} className="flex items-center gap-3 border-b border-line p-4 hover:bg-white/[0.02]">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl"><ListingThumb id={o.listing.id} imageAt={o.listing.imageAt} platform={o.listing.platform} categoryId={o.listing.categoryId} className="text-sm" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 font-semibold leading-snug text-white">{o.listing.title}</div>
                    <div className="mt-0.5 text-xs text-muted">{formatDate(o.createdAt)} · {naira(o.amount)} · <span className="font-mono">{orderRef(o.id)}</span></div>
                  </div>
                  {o.problem?.status === 'REPLACED' ? <span className="badge bg-[#10294A] text-[#7DB8FF]">Replaced</span> : refunded ? <span className="badge bg-line text-soft">Refunded</span> : o.problem && ['OPEN', 'ESCALATED'].includes(o.problem.status) ? <span className="badge bg-[#3D2E0A] text-warn">Reported</span> : <span className="badge bg-[#0F3B2C] text-success">Completed</span>}
                </Link>
                <div className="space-y-3 p-3 sm:p-4">
                  {refunded ? <p className="px-1 text-sm text-soft">Refunded to your wallet.</p> : <CredentialsBox lines={lines} download={false} />}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <Link href={`${base}/p/${o.listing.id}#reviews`} className="text-xs font-semibold text-accent-text">★ Rate this product</Link>
                    <Link href={`${base}/account/orders/${o.id}`} className="btn btn-ghost btn-sm">Open order · download · report</Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card"><EmptyState icon="🔑" title={q ? 'No orders match' : 'No orders yet'} text={q ? 'Try another search.' : 'Your logs appear here the moment you pay.'} action={q ? undefined : { href: base || '/', label: 'Browse products' }} /></div>
      )}
    </section>
  );
}

async function WalletTab({ customerId, balance, storeId, base, canTopUp }: { customerId: string; balance: number; storeId: string; base: string; canTopUp: boolean }) {
  // One wallet across stores: show every move on it, whichever store it happened in
  const members = await walletMembers(customerId);
  const [txs, providers, inSum, outSum] = await Promise.all([
    prisma.walletTx.findMany({ where: { customerId: { in: members } }, orderBy: { createdAt: 'desc' }, take: 50, include: { store: { select: { name: true } } } }),
    availableProviders(),
    prisma.walletTx.aggregate({ where: { customerId: { in: members }, amount: { gt: 0 } }, _sum: { amount: true } }),
    prisma.walletTx.aggregate({ where: { customerId: { in: members }, amount: { lt: 0 } }, _sum: { amount: true } }),
  ]);
  const icon = { DEPOSIT: '⬇', PURCHASE: '🛍', REFUND: '↩', ADJUSTMENT: '✎', REFERRAL: '🎁', CASHBACK: '💸' } as const;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <section className="space-y-5">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-accent to-[#7C3AED] p-6 text-white">
          <div aria-hidden="true" className="auth-grid absolute inset-0 opacity-30" />
          <div className="relative">
            <div className="text-sm text-white/80">Wallet balance</div>
            <div className="mt-1 font-display text-4xl font-bold">{naira(balance)}</div>
            <div className="mt-4 flex gap-6 text-sm">
              <div><div className="text-white/70">Added</div><div className="font-semibold">{naira(inSum._sum.amount ?? 0)}</div></div>
              <div><div className="text-white/70">Spent</div><div className="font-semibold">{naira(-(outSum._sum.amount ?? 0))}</div></div>
            </div>
          </div>
        </div>
        {canTopUp ? (
        <div className="card p-6">
          <h2 className="mb-1 text-lg font-semibold text-white">Top up</h2>
          <p className="mb-4 text-sm text-muted">Paid online and added instantly. Then buy in one tap.</p>
          <ActionForm action={startTopup} submit="Top up wallet" pendingText="Opening payment…">
            <StoreFields storeId={storeId} base={base} />
            <div>
              <label htmlFor="amount" className="label">Amount (₦)</label>
              <input id="amount" name="amount" type="number" min={100} step="any" required placeholder="5000" className="input" />
              <p className="mt-2 text-xs text-muted">Popular: ₦2,000 · ₦5,000 · ₦10,000 · ₦20,000</p>
            </div>
            <PayMethods providers={providers} />
          </ActionForm>
        </div>
        ) : (
          <p className="card p-5 text-sm text-muted">Refunds land here. Choose <b className="text-white">Wallet</b> when you buy to spend them.</p>
        )}
      </section>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Wallet history</h2>
        {txs.length ? (
          <ol className="relative space-y-4 border-l border-line pl-6">
            {txs.map((t) => (
              <li key={t.id} className="relative">
                <span aria-hidden="true" className={`absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full border border-line text-[11px] ${t.amount < 0 ? 'bg-panel2 text-soft' : 'bg-[#0F3B2C] text-success'}`}>{icon[t.type]}</span>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0"><div className="text-soft">{t.description}</div><div className="text-xs text-muted">{formatDate(t.createdAt)}{members.length > 1 && <> · {t.store.name}</>}</div></div>
                  <span className={`shrink-0 font-semibold ${t.amount < 0 ? 'text-danger' : 'text-success'}`}>{signedNaira(t.amount)}</span>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState icon="👛" title="No wallet activity yet" text="Top-ups, purchases, refunds and referral bonuses show up here." />
        )}
      </section>
    </div>
  );
}

async function SavedTab({ customerId, storeId, base }: { customerId: string; storeId: string; base: string }) {
  const saved = await prisma.wishlist.findMany({
    where: { customerId, listing: { active: true, hiddenByAdmin: false } },
    orderBy: { createdAt: 'desc' },
    take: 60,
    include: { listing: { include: { _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } } } } },
  });
  if (!saved.length) return <EmptyState icon="❤️" title="Nothing saved yet" text="Tap 🤍 Save on any product. We’ll alert you on your phone when its price drops or a flash deal starts." />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Turn on notifications in Overview to get price-drop alerts on your phone.</p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {saved.map(({ listing: l }) => (
          <div key={l.id} className="space-y-2">
            <ProductCard href={`${base}/p/${l.id}`} id={l.id} title={l.title} platform={l.platform} {...cardPrice(l)} imageAt={l.imageAt} categoryId={l.categoryId} stock={stockOf(l)} />
            <form action={removeSaved}>
              <StoreFields storeId={storeId} base={base} />
              <input type="hidden" name="listingId" value={l.id} />
              <button className="w-full text-center text-xs text-muted hover:text-danger">Remove</button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}

async function HistoryTab({ customerId, base }: { customerId: string; base: string }) {
  const [checkouts, payments] = await Promise.all([
    prisma.checkout.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 50, include: { listing: { select: { title: true } } } }),
    prisma.payment.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 50 }),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Checkouts</h2>
        {checkouts.length ? (
          <ul className="divide-y divide-line">
            {checkouts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate text-white">{c.quantity} × {c.listing.title}</div>
                  <div className="text-xs text-muted">{formatDate(c.createdAt)} · <span className="font-mono">{c.reference}</span></div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">{naira(c.amount)}</span>
                  <span className={`badge ${CHECKOUT_STATUS[c.status][1]}`}>{CHECKOUT_STATUS[c.status][0]}</span>
                  {c.status === 'AWAITING_PAYMENT' && c.expiresAt > new Date() && <Link href={`${base}/checkout/${c.reference}`} className="btn btn-primary btn-sm">Pay</Link>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="🧾" title="No checkouts yet" />
        )}
      </section>
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Payments</h2>
        {payments.length ? (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="text-white">{p.purpose === 'TOPUP' ? 'Wallet top-up' : 'Order payment'} · {PROVIDER_NAME[p.provider]}</div>
                  <div className="text-xs text-muted">{formatDate(p.createdAt)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">{naira(p.amount)}</span>
                  <span className={`badge ${PAY_STATUS[p.status][1]}`}>{PAY_STATUS[p.status][0]}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="💳" title="No payments yet" text="Every Flutterwave and Paystack payment you make here is listed." />
        )}
      </section>
    </div>
  );
}

async function ReferralsTab({ customer, store, base }: { customer: { id: string; referralCode: string }; store: { referralPercent: number; referralMinDeposit: number }; base: string }) {
  const [friends, earned] = await Promise.all([
    prisma.customer.findMany({ where: { referredById: customer.id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, name: true, createdAt: true, referralPaid: true } }),
    prisma.walletTx.aggregate({ where: { customerId: customer.id, type: 'REFERRAL' }, _sum: { amount: true } }),
  ]);
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
  const refLink = `${origin}${base}/signup?ref=${customer.referralCode}`;
  const share = `https://wa.me/?text=${encodeURIComponent(`Get logs here: ${refLink}`)}`;
  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0E7C4A] to-[#065F46] p-6 text-white sm:p-8">
        <div aria-hidden="true" className="auth-grid absolute inset-0 opacity-30" />
        <div className="relative">
          <span className="emoji text-4xl" aria-hidden="true">🎁</span>
          <h2 className="mt-3 font-display text-2xl font-bold">Earn {store.referralPercent}% for every friend</h2>
          <p className="mt-2 text-white/80">When a friend you invite tops up {store.referralMinDeposit ? `${naira(store.referralMinDeposit)} or more` : ''} for the first time, {store.referralPercent}% goes straight into your wallet.</p>
          <div className="mt-5 flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-sm">{refLink}</span>
            <CopyButton value={refLink} label="Referral link" />
          </div>
          <a href={share} target="_blank" rel="noopener noreferrer" className="btn mt-4 bg-white text-[#065F46] hover:bg-white/90">Share on WhatsApp</a>
        </div>
      </section>
      <section className="card p-6">
        <div className="grid grid-cols-2 gap-4">
          <div><div className="text-sm text-muted">Friends joined</div><div className="font-display text-3xl font-bold text-white">{friends.length}</div></div>
          <div><div className="text-sm text-muted">You earned</div><div className="font-display text-3xl font-bold text-success">{naira(earned._sum.amount ?? 0)}</div></div>
        </div>
        <h3 className="mb-2 mt-6 text-sm font-semibold text-white">Your friends</h3>
        {friends.length ? (
          <ul className="space-y-2">
            {friends.map((fr) => (
              <li key={fr.id} className="flex items-center gap-3 text-sm">
                <Avatar name={fr.name} size={28} />
                <span className="min-w-0 flex-1 truncate text-soft">{fr.name}</span>
                <span className={`badge ${fr.referralPaid ? 'bg-[#0F3B2C] text-success' : 'bg-line text-soft'}`}>{fr.referralPaid ? 'Bonus paid' : 'Not topped up yet'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nobody yet. Share your link to start earning.</p>
        )}
      </section>
    </div>
  );
}

async function ApiKeys({ customerId, storeId, base }: { customerId: string; storeId: string; base: string }) {
  const keys = await prisma.storeApiKey.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' } });
  if (!keys.length) return null;
  return (
    <ul className="divide-y divide-line">
      {keys.map((k) => (
        <li key={k.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span><span className="font-mono text-soft">{k.prefix}…</span> <span className="text-muted">{k.name}</span></span>
          {k.revokedAt ? (
            <span className="badge bg-line text-soft">Revoked</span>
          ) : (
            <form action={revokeApiKey}>
              <StoreFields storeId={storeId} base={base} />
              <input type="hidden" name="id" value={k.id} />
              <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Revoke</SubmitButton>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
