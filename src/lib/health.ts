import { prisma } from './db';
import { getSettings } from './settings';
import { features } from './plans';
import { supplierBalance, supplierConfigured, supplierState } from './supplier';
import { naira, timeAgo } from './format';

export type CheckStatus = 'ok' | 'warn' | 'fail';
export type Check = { group: string; name: string; status: CheckStatus; detail: string; fix?: string; href?: string };

const ms = (t0: number) => Math.round(performance.now() - t0);

async function timed<T>(fn: () => Promise<T>): Promise<{ value?: T; error?: string; ms: number }> {
  const t0 = performance.now();
  try {
    return { value: await fn(), ms: ms(t0) };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 160) : 'error', ms: ms(t0) };
  }
}

/** Is a payment gateway key accepted? (Read-only call; moves no money.) */
async function gatewayKey(url: string, key: string | undefined) {
  if (!key) return { status: 'missing' as const };
  const r = await timed(() => fetch(url, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(8000) }));
  if (r.error) return { status: 'down' as const, error: r.error, ms: r.ms };
  const code = r.value!.status;
  return { status: code === 200 ? ('ok' as const) : code === 401 || code === 403 ? ('bad' as const) : ('down' as const), code, ms: r.ms };
}

/** Loads one page of our own site, like a visitor would. */
async function page(origin: string, path: string) {
  const r = await timed(() => fetch(`${origin}${path}`, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'SiteChecker/1.0' } }));
  if (r.error) return { ok: false, detail: `Didn’t load: ${r.error}`, ms: r.ms };
  const code = r.value!.status;
  return { ok: code >= 200 && code < 400, code, ms: r.ms, detail: `HTTP ${code} in ${(r.ms / 1000).toFixed(1)}s` };
}

/** Every check on the admin "Site checker" page. Read-only: nothing is changed or charged. */
export async function runHealthChecks(origin: string): Promise<Check[]> {
  const out: Check[] = [];
  const s = await getSettings();
  const now = Date.now();

  // ── Database
  const db = await timed(() => prisma.$queryRaw`SELECT 1`);
  out.push({
    group: 'Core',
    name: 'Database',
    status: db.error ? 'fail' : db.ms > 1500 ? 'warn' : 'ok',
    detail: db.error ? `Can’t reach the database: ${db.error}` : `Connected in ${db.ms} ms`,
    fix: db.error ? 'Check DATABASE_URL in Vercel and that the Neon database is running.' : db.ms > 1500 ? 'The database is slow to answer. It may be waking up; check again in a minute.' : undefined,
  });

  // ── Secret settings (names only, values are never shown)
  const env: [string, boolean, string][] = [
    ['AUTH_SECRET', true, 'Logins can’t work without it.'],
    ['ENCRYPTION_KEY', true, 'Logs (passwords) can’t be saved or shown without it.'],
    ['SITE_URL', true, 'Links in emails, sitemaps and payments may point to the wrong address.'],
    ['PAYSTACK_SECRET_KEY', false, 'Paystack payments are off.'],
    ['FLW_SECRET_KEY', false, 'Flutterwave payments are off.'],
    ['FLW_SECRET_HASH', false, 'Flutterwave webhooks can’t be verified, so some payments may need recovery.'],
    ['YPG_API_KEY', false, 'YoungPG products can’t be bought.'],
    ['VERCEL_TOKEN', false, 'Sellers’ custom domains can’t be connected automatically.'],
  ];
  const missingRequired = env.filter(([k, req]) => req && !process.env[k]);
  const missingOptional = env.filter(([k, req]) => !req && !process.env[k]);
  out.push({
    group: 'Core',
    name: 'Secret settings',
    status: missingRequired.length ? 'fail' : missingOptional.length ? 'warn' : 'ok',
    detail: missingRequired.length || missingOptional.length ? `Missing: ${[...missingRequired, ...missingOptional].map(([k]) => k).join(', ')}` : 'All set',
    fix: [...missingRequired, ...missingOptional].map(([k, , why]) => `${k}: ${why}`).join(' ') + (missingRequired.length || missingOptional.length ? ' Add them in Vercel → Settings → Environment Variables, then redeploy.' : '') || undefined,
  });

  // ── Payments
  const [ps, flw] = await Promise.all([
    s.paystack ? gatewayKey('https://api.paystack.co/balance', process.env.PAYSTACK_SECRET_KEY) : Promise.resolve(null),
    s.flutterwave ? gatewayKey('https://api.flutterwave.com/v3/balances', process.env.FLW_SECRET_KEY) : Promise.resolve(null),
  ]);
  for (const [name, r, on] of [['Paystack', ps, s.paystack], ['Flutterwave', flw, s.flutterwave]] as const) {
    if (!on) {
      out.push({ group: 'Payments', name, status: 'warn', detail: 'Switched off in Settings', fix: 'Turn it on in Admin → Settings if you want customers to pay with it.', href: '/admin/settings' });
      continue;
    }
    out.push({
      group: 'Payments',
      name,
      status: r!.status === 'ok' ? 'ok' : r!.status === 'down' ? 'warn' : 'fail',
      detail:
        r!.status === 'ok' ? `Key accepted (${r!.ms} ms)` : r!.status === 'missing' ? 'No secret key' : r!.status === 'bad' ? 'The secret key was rejected' : `Not reachable right now${'code' in r! && r!.code ? ` (HTTP ${r!.code})` : ''}`,
      fix: r!.status === 'bad' ? `Copy the live secret key from your ${name} dashboard into Vercel again.` : r!.status === 'missing' ? `Add the ${name} secret key in Vercel.` : r!.status === 'down' ? `${name} may be having problems. Check again in a few minutes.` : undefined,
    });
  }
  if (!s.paystack && !s.flutterwave) out.push({ group: 'Payments', name: 'Online payments', status: 'fail', detail: 'Both gateways are off: nobody can pay online', href: '/admin/settings' });

  const [stuck, failed24, ok24] = await Promise.all([
    prisma.payment.count({ where: { status: 'PENDING', createdAt: { lt: new Date(now - 30 * 60_000), gt: new Date(now - 3 * 86_400_000) } } }),
    prisma.payment.count({ where: { status: 'FAILED', createdAt: { gt: new Date(now - 86_400_000) } } }),
    prisma.payment.count({ where: { status: 'SUCCESS', createdAt: { gt: new Date(now - 86_400_000) } } }),
  ]);
  out.push({
    group: 'Payments',
    name: 'Unfinished payments',
    status: stuck > 5 ? 'warn' : 'ok',
    detail: stuck ? `${stuck} payment${stuck === 1 ? '' : 's'} started but not finished in the last 3 days` : 'None waiting',
    fix: stuck ? 'Most are people who closed the payment page. Use Payment recovery if a customer says they paid.' : undefined,
    href: stuck ? '/admin/payments?status=PENDING' : undefined,
  });
  if (failed24 + ok24 >= 5) {
    const rate = ok24 / (failed24 + ok24);
    out.push({ group: 'Payments', name: 'Payment success (24h)', status: rate < 0.5 ? 'warn' : 'ok', detail: `${Math.round(rate * 100)}% successful (${ok24} of ${ok24 + failed24})`, href: '/admin/payments' });
  }

  // ── YoungPG
  if (!supplierConfigured()) {
    out.push({ group: 'Supplier', name: 'YoungPG', status: 'warn', detail: 'Not connected (no YPG_API_KEY)', href: '/admin/supplier' });
  } else {
    const [bal, st] = await Promise.all([timed(() => supplierBalance()), supplierState()]);
    const b = bal.value ?? null;
    out.push({
      group: 'Supplier',
      name: 'YoungPG wallet',
      status: b === null ? 'fail' : b < s.supplierLowBalance * 100 ? 'fail' : 'ok',
      detail: b === null ? 'Couldn’t read the balance (key wrong or YoungPG down)' : `${naira(b)}${b < s.supplierLowBalance * 100 ? ` — below your ${naira(s.supplierLowBalance * 100)} alert` : ''}`,
      fix: b !== null && b < s.supplierLowBalance * 100 ? 'Top up on youngpgmedia.com.ng: when it runs out, YoungPG orders fail and customers get refunded.' : b === null ? 'Check YPG_API_KEY in Vercel.' : undefined,
      href: '/admin/supplier',
    });
    const last = st.lastSync ? new Date(st.lastSync).getTime() : 0;
    out.push({
      group: 'Supplier',
      name: 'Product sync',
      status: st.lastError ? 'fail' : !last || now - last > 3 * 3_600_000 ? 'warn' : 'ok',
      detail: st.lastError ? `Last sync failed: ${st.lastError}` : last ? `Last synced ${timeAgo(new Date(last))} · ${st.lastCount ?? 0} products` : 'Never synced',
      fix: st.lastError || !last || now - last > 3 * 3_600_000 ? 'Open Supplier and press Sync now.' : undefined,
      href: '/admin/supplier',
    });
  }

  // ── Stores & products
  const [stores, liveListings, emptyListings] = await Promise.all([
    prisma.store.findMany({ select: { id: true, plan: true, activeUntil: true, suspended: true, reportBlocked: true, owner: { select: { role: true } } } }),
    prisma.listing.count({ where: { active: true, hiddenByAdmin: false } }),
    prisma.listing.count({ where: { active: true, hiddenByAdmin: false, supplier: null, credentials: { none: { status: 'AVAILABLE' } } } }),
  ]);
  const live = stores.filter((x) => features(x).live);
  const own = stores.find((x) => x.owner.role === 'ADMIN');
  out.push({
    group: 'Store',
    name: 'Your official store',
    status: !own ? 'warn' : features(own).live ? 'ok' : 'fail',
    detail: !own ? 'No admin store yet' : features(own).live ? 'Live' : 'Not live: buyers who sign up on the main site can’t shop',
    fix: own && !features(own).live ? 'Extend its plan in Sellers & stores.' : undefined,
    href: '/admin/sellers',
  });
  out.push({ group: 'Store', name: 'Live stores', status: live.length ? 'ok' : 'warn', detail: `${live.length} live of ${stores.length}` });
  out.push({
    group: 'Store',
    name: 'Products',
    status: liveListings ? 'ok' : 'warn',
    detail: `${liveListings.toLocaleString()} for sale${emptyListings ? ` · ${emptyListings} sellers’ products are sold out` : ''}`,
    href: '/admin/products',
  });

  // ── Settings people see
  const missing: string[] = [];
  if (!s.whatsapp) missing.push('WhatsApp number (Help button, Forgot password)');
  if (!s.whatsappChannel) missing.push('WhatsApp channel');
  out.push({ group: 'Store', name: 'Contact details', status: missing.length ? 'warn' : 'ok', detail: missing.length ? `Missing: ${missing.join(', ')}` : 'WhatsApp and channel set', href: '/admin/settings' });

  // ── Pages, loaded like a visitor would
  const product = await prisma.listing.findFirst({ where: { active: true, hiddenByAdmin: false, store: { id: { in: live.map((x) => x.id) } } }, select: { id: true, store: { select: { slug: true } } } });
  const paths: [string, string][] = [
    ['Home page', '/'],
    ['Marketplace', '/marketplace'],
    ['Sign up', '/signup'],
    ['Log in', '/login'],
    ['API docs', '/developers'],
    ['Sitemap (Google)', '/sitemap.xml'],
    ['App install file', '/manifest.webmanifest'],
    ...(product ? ([['A product page', `/s/${product.store.slug}/p/${product.id}`], ['A store page', `/s/${product.store.slug}`]] as [string, string][]) : []),
  ];
  const results = await Promise.all(paths.map(([, p]) => page(origin, p)));
  paths.forEach(([name, p], i) => {
    const r = results[i]!;
    out.push({
      group: 'Pages',
      name,
      status: !r.ok ? 'fail' : r.ms > 6000 ? 'warn' : 'ok',
      detail: r.detail,
      fix: !r.ok ? 'This page is broken for visitors. Send me (Claude) a screenshot of it.' : r.ms > 6000 ? 'Loading slowly.' : undefined,
      href: p.endsWith('.xml') || p.endsWith('.webmanifest') ? undefined : p,
    });
  });

  // ── Errors visitors hit (reported by their browsers)
  const errors = await prisma.activity.count({ where: { action: 'site.error', createdAt: { gt: new Date(now - 86_400_000) } } });
  out.push({
    group: 'Errors',
    name: 'Errors on visitors’ screens (24h)',
    status: errors > 10 ? 'fail' : errors ? 'warn' : 'ok',
    detail: errors ? `${errors} error${errors === 1 ? '' : 's'} — see the list below` : 'None',
  });

  return out;
}
