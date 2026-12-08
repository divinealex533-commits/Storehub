import { prisma } from './db';
import { logActivity } from './activity';
import { encryptSecret } from './crypto';
import { BuyError } from './errors';
import { getSettings } from './settings';
import { later, notifyAdmins } from './push';
import { naira } from './format';

/**
 * YoungPG supplier (youngpgmedia.com.ng reseller API).
 * Their products are copied into the admin's official store, priced with your markup.
 * When a customer pays for one, we buy it from YoungPG with your YoungPG wallet and deliver it.
 * Set YPG_API_KEY in Vercel (scopes: listings:read, orders:read, orders:write, wallet:read).
 */

export const SUPPLIER = 'ypg';
const API = 'https://youngpgmedia.com.ng/api/v1';
const STATE_KEY = 'supplier:ypg';
const STORE_SLUG = 'official';
/** How often products and stock are refreshed automatically */
const SYNC_EVERY_MS = 15 * 60 * 1000;

export const supplierConfigured = () => Boolean(process.env.YPG_API_KEY);

type Envelope<T> = { success?: boolean; message?: string; data?: T; meta?: Record<string, unknown> };

class SupplierError extends Error {
  constructor(message: string, public status = 0, public uncertain = false) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<T> {
  const key = process.env.YPG_API_KEY;
  if (!key) throw new SupplierError('YoungPG API key is not set.');
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers: { 'X-API-Key': key, Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    // Timed out or network failed: for a purchase we can't know if it went through.
    throw new SupplierError('Could not reach YoungPG.', 0, true);
  }
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.success === false) throw new SupplierError(body.message || `YoungPG error ${res.status}`, res.status, res.status === 502 || res.status >= 500);
  return body.data as T;
}

/* ───────── State (last sync, errors) ───────── */

export type SupplierState = { storeId?: string; lastSync?: string; lastError?: string; lastCount?: number; lastBalance?: number; lastBalanceAt?: string; lowAlertAt?: string };

export async function supplierState(): Promise<SupplierState> {
  const row = await prisma.setting.findUnique({ where: { key: STATE_KEY } });
  try {
    return row ? (JSON.parse(row.value) as SupplierState) : {};
  } catch {
    return {};
  }
}

async function saveState(patch: Partial<SupplierState>) {
  const next = { ...(await supplierState()), ...patch };
  await prisma.setting.upsert({ where: { key: STATE_KEY }, create: { key: STATE_KEY, value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  return next;
}

/** The admin's own store that holds supplier products (made the first time). */
export async function officialStore() {
  // The admin's own store (an admin account owns at most one store)
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, include: { store: true } });
  if (!admin) throw new Error('No admin account.');
  if (admin.store) return admin.store;
  const s = await getSettings();
  const taken = await prisma.store.findUnique({ where: { slug: STORE_SLUG }, select: { id: true } });
  return prisma.store.create({
    data: {
      ownerId: admin.id,
      name: `${s.name} Official`,
      slug: taken ? `${STORE_SLUG}-store` : STORE_SLUG,
      bio: 'Official store: aged accounts, numbers and more, delivered instantly.',
      plan: 'PRO',
      activeUntil: new Date('2099-12-31'),
      featured: true,
      whatsapp: s.whatsapp,
      accentColor: '#7C3AED',
    },
  });
}

/* ───────── Prices ───────── */

/** Supplier price + your markup (₦ set in Admin → Supplier). Kobo in, kobo out. */
export async function retailPrice(costKobo: number) {
  const { supplierMarkup } = await getSettings();
  return costKobo + Math.max(0, Math.round(supplierMarkup)) * 100;
}

const toKobo = (v: unknown) => Math.round(Number(String(v ?? '0').replace(/,/g, '')) * 100) || 0;

/* ───────── Syncing the catalog ───────── */

type YpgListing = {
  slug?: string;
  title?: string;
  name?: string;
  description?: string;
  price_ngn?: string | number;
  total_price?: string | number;
  available_stock?: number | string;
  category?: { id?: number | string; name?: string } | string | null;
  category_name?: string;
  subcategory?: { name?: string } | string | null;
  subcategory_name?: string;
  platform?: string;
};

/**
 * The only products never shown: ones that are themselves fraud or abuse tools, or that say they are
 * hacked/stolen. Everything else from the supplier is shown.
 */
const BLOCKED = [
  /\b(hacked|stolen|phished|fullz|cvv|bank\s*logs?|cc\s*logs?|stealer\s*logs?)\b/i,
  /\b(fake\s+bank|bank\s+balance|fake\s+(alert|receipt|proof))/i,
  /(undress|cloth(es|ing)?\s*remov|nudif|deep\s*fake|voice\s*clon|clone\s+any)/i,
  /(convince\s+your|working\s+client|paper\s+holding)/i,
  /\b(working\s+formats?|full\s+format|formats?\s+(and|&)\s+tutorial|\d+\+?\s*formats)\b/i,
];
export const isBlockedProduct = (title: string, description = '') => BLOCKED.some((r) => r.test(`${title} ${description}`));

/** A short platform label from the product title, e.g. "LinkedIn", "Discord". */
const PLATFORMS = ['Instagram', 'Facebook', 'TikTok', 'Twitter', 'LinkedIn', 'Discord', 'Telegram', 'WhatsApp', 'YouTube', 'Snapchat', 'Reddit', 'Pinterest', 'Gmail', 'Outlook', 'Hotmail', 'Yahoo', 'Zoho', 'iCloud', 'Amazon', 'Apple', 'Netflix', 'Spotify', 'ChatGPT', 'Google Voice', 'TextNow', 'Linode', 'VPN', 'Proxy', 'Gift Card', 'Virtual Card'];
function platformOf(title: string) {
  const low = title.toLowerCase();
  return PLATFORMS.find((p) => low.includes(p.toLowerCase())) ?? (/\bx\b/i.test(title) ? 'Twitter' : 'Accounts');
}

/** Sorting supplier products into the site's categories by their title (first match wins). */
const CATEGORY_RULES: { name: string; emoji: string; test: RegExp }[] = [
  { name: 'Instagram', emoji: '📸', test: /\b(instagram|ig)\b/i },
  { name: 'Facebook', emoji: '📘', test: /\b(facebook|faceb00k|fb)\b/i },
  { name: 'TikTok', emoji: '🎵', test: /tik\s*tok/i },
  { name: 'Twitter / X', emoji: '🐦', test: /\btwitter\b|\bx\s+accounts?\b/i },
  { name: 'YouTube', emoji: '📺', test: /youtube/i },
  { name: 'LinkedIn', emoji: '💼', test: /linkedin/i },
  { name: 'Reddit', emoji: '👽', test: /reddit/i },
  { name: 'Texting apps', emoji: '💬', test: /textnow|talkatone|textplus|text\s*free|google\s*voice|\bgv\b|whatsapp|\bsms\s+number/i },
  { name: 'VPN & tools', emoji: '🛡️', test: /\bvpn\b/i },
  { name: 'Cloud & proxies', emoji: '☁️', test: /proxy|proxies|\bcloud\b|vps|azure|linode|vultr|kamatera|ovh|oracle/i },
  { name: 'Gift cards', emoji: '🎁', test: /gift\s*card|virtual\s*card|prepaid|e-?reward/i },
  { name: 'Streaming & AI', emoji: '🎬', test: /netflix|showmax|prime\s*video|spotify|disney|hbo|chatgpt|openai|perplexity|meta\s*ai|telegram\s*premium|\bai\b/i },
  { name: 'Shopping accounts', emoji: '🛒', test: /amazon|walmart|shein|ebay|aliexpress|temu/i },
  { name: 'More social media', emoji: '🌐', test: /discord|snapchat|pinterest|tumblr|\bpof\b|tagged|meet\s*me|tinder|bumble|badoo|telegram/i },
  { name: 'Email accounts', emoji: '✉️', test: /gmail|outlook|hotmail|yahoo|mail\.com|zoho|haromail|icloud|apple\s*id|\bemail\s+accounts?\b|\bmail\b/i },
];

function categoryRuleFor(title: string) {
  return CATEGORY_RULES.find((r) => r.test.test(title)) ?? null;
}

const nameOf = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && 'name' in v ? String((v as { name?: unknown }).name ?? '') : '');

/** Copies YoungPG's catalog into the official store: new products, prices and stock. */
export async function syncSupplier(opts: { force?: boolean } = {}) {
  if (!supplierConfigured()) return { ok: false as const, error: 'Add YPG_API_KEY in Vercel first.' };
  const state = await supplierState();
  if (!opts.force && state.lastSync && Date.now() - new Date(state.lastSync).getTime() < SYNC_EVERY_MS) return { ok: true as const, skipped: true, count: state.lastCount ?? 0 };
  // Mark the start so two visitors don't both start a sync
  await saveState({ lastSync: new Date().toISOString() });

  try {
    const store = await officialStore();
    let categories = await prisma.category.findMany();
    // Make sure every category the rules use exists (added after the admin's own ones)
    let order = Math.max(0, ...categories.map((c) => c.order)) + 1;
    for (const r of CATEGORY_RULES) {
      if (!categories.some((c) => c.name.toLowerCase() === r.name.toLowerCase())) {
        await prisma.category.create({ data: { name: r.name, emoji: r.emoji, order: order++ } }).catch(() => undefined);
      }
    }
    categories = await prisma.category.findMany();
    const byName = (n: string) => categories.find((c) => c.name.toLowerCase() === n.toLowerCase())?.id ?? null;
    const catFor = (names: string[]) => {
      for (const n of names) {
        const low = n.toLowerCase();
        if (!low) continue;
        const hit = categories.find((c) => low.includes(c.name.toLowerCase().split(' ')[0]!) || c.name.toLowerCase().includes(low));
        if (hit) return hit.id;
      }
      return categories.find((c) => c.name.toLowerCase() === 'others')?.id ?? null;
    };

    const items: YpgListing[] = [];
    // Keep asking for the next page until YoungPG returns an empty one (their page size can be smaller than asked)
    const seenRefs = new Set<string>();
    for (let page = 1; page <= 80; page++) {
      const data = await call<YpgListing[] | { data?: YpgListing[] }>(`/listings?per_page=100&page=${page}`);
      const rows = Array.isArray(data) ? data : (data?.data ?? []);
      const fresh = rows.filter((r) => r.slug && !seenRefs.has(String(r.slug)));
      if (!fresh.length) break;
      for (const r of fresh) seenRefs.add(String(r.slug));
      items.push(...fresh);
    }

    const markup = Math.max(0, Math.round((await getSettings()).supplierMarkup)) * 100;
    const seen: string[] = [];
    const jobs: (() => Promise<unknown>)[] = [];
    for (const it of items) {
      const ref = String(it.slug ?? '').trim();
      const title = String(it.title ?? it.name ?? '').trim().slice(0, 120);
      if (!ref || !title) continue;
      if (isBlockedProduct(title, String(it.description ?? ''))) continue;
      seen.push(ref);
      const cost = toKobo(it.price_ngn ?? it.total_price);
      if (cost <= 0) continue;
      const stock = Math.max(0, Math.floor(Number(it.available_stock ?? 0)) || 0);
      const cat = nameOf(it.category) || it.category_name || '';
      const sub = nameOf(it.subcategory) || it.subcategory_name || '';
      const price = cost + markup;
      jobs.push(() => prisma.listing.upsert({
        where: { supplier_supplierRef: { supplier: SUPPLIER, supplierRef: ref } },
        create: {
          storeId: store.id,
          supplier: SUPPLIER,
          supplierRef: ref,
          title,
          platform: (it.platform || sub || cat || platformOf(title)).slice(0, 40),
          description: String(it.description ?? '').slice(0, 4000),
          categoryId: (categoryRuleFor(title) && byName(categoryRuleFor(title)!.name)) || catFor([cat, sub]),
          price,
          supplierCost: cost,
          supplierStock: stock,
        },
        update: {
          supplierCost: cost,
          supplierStock: stock,
          price,
          title,
          ...(!it.platform && !sub && !cat ? { platform: platformOf(title) } : {}),
          ...(categoryRuleFor(title) ? { categoryId: byName(categoryRuleFor(title)!.name) } : {}),
          // Back on sale if YoungPG lists it again (the admin hides products with hiddenByAdmin instead)
          active: true,
        },
      }));
    }
    // 10 at a time, so hundreds of products sync quickly
    for (let i = 0; i < jobs.length; i += 10) await Promise.all(jobs.slice(i, i + 10).map((j) => j()));
    // Products YoungPG no longer lists (or that we never sell): sold out and hidden
    await prisma.listing.updateMany({ where: { supplier: SUPPLIER, supplierRef: { notIn: seen } }, data: { supplierStock: 0, active: false } });
    await saveState({ storeId: store.id, lastSync: new Date().toISOString(), lastError: '', lastCount: seen.length });
    await checkSupplierBalance();
    return { ok: true as const, count: seen.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Sync failed';
    await saveState({ lastError: msg });
    return { ok: false as const, error: msg };
  }
}

/* ───────── Low balance alert ───────── */

const ALERT_EVERY_MS = 6 * 3_600_000;

/**
 * Reads the YoungPG wallet, remembers it, and warns the admin (phone notification + activity log)
 * when it drops below the limit set in Admin → Supplier. At most one warning every 6 hours.
 */
export async function checkSupplierBalance(opts: { failed?: boolean } = {}) {
  if (!supplierConfigured()) return null;
  const balance = await supplierBalance();
  if (balance === null) return null;
  const [state, s] = await Promise.all([supplierState(), getSettings()]);
  const limit = s.supplierLowBalance * 100;
  const low = balance < limit;
  const due = !state.lowAlertAt || Date.now() - new Date(state.lowAlertAt).getTime() > ALERT_EVERY_MS;
  await saveState({ lastBalance: balance, lastBalanceAt: new Date().toISOString(), ...(low ? {} : { lowAlertAt: '' }) });
  if (low && (due || opts.failed)) {
    await saveState({ lowAlertAt: new Date().toISOString() });
    const title = opts.failed ? '🚨 YoungPG wallet empty: a sale failed' : `⚠️ YoungPG balance low: ${naira(balance)}`;
    notifyAdmins({ title, body: `Top up your YoungPG wallet so customers' orders don't fail. Your alert limit is ${naira(limit)}.`, url: '/admin/supplier', tag: 'ypg-balance' });
    await logActivity({ actor: 'admin', action: 'supplier.low_balance', detail: `${title}. Top up at youngpgmedia.com.ng.` });
  }
  return balance;
}

/* ───────── Buying from YoungPG ───────── */

/** "email:password:extra" → login, password, details */
function splitAccount(line: string) {
  const raw = String(line).trim();
  const sep = raw.includes(':') ? ':' : raw.includes('|') ? '|' : null;
  if (!sep) return { login: raw.slice(0, 300), password: '', notes: '' };
  const [login, password = '', ...rest] = raw.split(sep);
  return { login: login!.trim().slice(0, 300), password: password.trim(), notes: rest.join(sep).trim().slice(0, 2000) };
}

async function addAccounts(listing: { id: string; storeId: string }, orderId: string, accounts: string[]) {
  const rows = accounts.map(splitAccount).filter((a) => a.login);
  if (!rows.length) return 0;
  await prisma.credential.createMany({
    data: rows.map((a) => ({ storeId: listing.storeId, listingId: listing.id, login: a.login, secretEnc: encryptSecret({ password: a.password, notes: a.notes }), supplierOrderId: orderId })),
  });
  return rows.length;
}

/**
 * Makes sure `qty` logins of a supplier product are in stock here, buying the shortfall from YoungPG.
 * Call it only once the buyer has been checked to have the money.
 * If the sale then fails, the bought logins simply stay in stock for the next buyer.
 */
export async function ensureSupplierStock(listingId: string, qty: number) {
  const listing = await prisma.listing.findUnique({ where: { id: listingId }, select: { id: true, storeId: true, supplier: true, supplierRef: true, supplierStock: true, title: true } });
  if (!listing?.supplier || !listing.supplierRef) return;
  if (isBlockedProduct(listing.title)) throw new BuyError('That product is not available.');
  const have = await prisma.credential.count({ where: { listingId, status: 'AVAILABLE' } });
  const need = qty - have;
  if (need <= 0) return;
  if (need > listing.supplierStock) throw new BuyError(listing.supplierStock ? `Only ${have + listing.supplierStock} left in stock.` : 'Out of stock.');
  try {
    const r = await call<{ order_id?: string | number; accounts?: string[] }>('/purchase', { method: 'POST', body: JSON.stringify({ slug: listing.supplierRef, quantity: need }) }, 25_000);
    const added = await addAccounts(listing, String(r?.order_id ?? ''), r?.accounts ?? []);
    await prisma.listing.update({ where: { id: listing.id }, data: { supplierStock: { decrement: Math.min(listing.supplierStock, need) } } });
    later(() => checkSupplierBalance().then(() => undefined));
    if (added < need) throw new BuyError('This product is being restocked. Please try again in a minute.');
  } catch (e) {
    if (e instanceof BuyError) throw e;
    const err = e as SupplierError;
    await logActivity({
      actor: 'admin',
      action: 'supplier.failed',
      detail: err.uncertain
        ? `YoungPG did not answer while buying ${need} × ${listing.title}. Open Admin → Supplier and press “Recover missed orders”.`
        : `YoungPG refused to sell ${need} × ${listing.title}: ${err.message}`,
    });
    if (/balance/i.test(err.message)) {
      later(() => checkSupplierBalance({ failed: true }).then(() => undefined));
      throw new BuyError('This product is temporarily unavailable. Please try again later.');
    }
    if (/stock/i.test(err.message)) {
      await prisma.listing.update({ where: { id: listing.id }, data: { supplierStock: 0 } });
      throw new BuyError('Out of stock.');
    }
    throw new BuyError('This product is temporarily unavailable. Please try again in a minute.');
  }
}

/** Pulls in accounts from recent YoungPG orders that never reached the site (e.g. after a timeout). */
export async function recoverMissedOrders() {
  const known = new Set(
    (await prisma.credential.findMany({ where: { supplierOrderId: { not: null } }, select: { supplierOrderId: true }, distinct: ['supplierOrderId'] })).map((c) => c.supplierOrderId!),
  );
  const data = await call<Array<{ id?: string | number; order_id?: string | number }> | { data?: Array<{ id?: string | number; order_id?: string | number }> }>('/orders?per_page=50');
  const list = Array.isArray(data) ? data : (data?.data ?? []);
  let recovered = 0;
  for (const o of list) {
    const id = String(o.id ?? o.order_id ?? '');
    if (!id || known.has(id)) continue;
    const full = await call<{ accounts?: string[]; listing?: { slug?: string }; slug?: string; listing_slug?: string; credentials?: string[] }>(`/orders/${encodeURIComponent(id)}`);
    const slug = full?.listing?.slug ?? full?.slug ?? full?.listing_slug;
    if (!slug) continue;
    const listing = await prisma.listing.findUnique({ where: { supplier_supplierRef: { supplier: SUPPLIER, supplierRef: slug } }, select: { id: true, storeId: true } });
    if (!listing) continue;
    recovered += await addAccounts(listing, id, full?.accounts ?? full?.credentials ?? []);
  }
  return recovered;
}

export async function supplierBalance() {
  try {
    const d = await call<{ balance_ngn?: string | number }>('/user/balance', {}, 10_000);
    return toKobo(d?.balance_ngn);
  } catch {
    return null;
  }
}

/** Reprices every supplier product: their price + the markup (naira). */
export async function repriceSupplier(markupNaira: number) {
  const add = Math.max(0, Math.round(markupNaira)) * 100;
  // One statement for all products, so the change is instant even with hundreds of them
  return prisma.$executeRaw`UPDATE "Listing" SET price = "supplierCost" + ${add} WHERE supplier = ${SUPPLIER}`;
}
