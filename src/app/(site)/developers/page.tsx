import Link from 'next/link';
import { headers } from 'next/headers';
import { getSession } from '@/lib/auth';
import { originFrom } from '@/lib/payments';
import { getSettings } from '@/lib/settings';

export const metadata = { title: 'API for resellers' };
export const dynamic = 'force-dynamic';

function Code({ children }: { children: string }) {
  return <pre className="max-w-full overflow-x-auto rounded-xl bg-[#070B17] p-4 font-mono text-[13px] leading-relaxed text-soft">{children}</pre>;
}

const ENDPOINTS = [
  ['GET', '/products', 'Every product in every live store. Filters: q, category, store (slug), in_stock=1, page.'],
  ['GET', '/products/{id}', 'One product, with stock and public previews.'],
  ['GET', '/categories', 'Categories, with how many products each has.'],
  ['GET', '/balance', 'Your wallet balance.'],
  ['POST', '/orders', 'Buy: {"product_id": "…", "quantity": 1}. Paid from your wallet; returns the logins.'],
  ['GET', '/orders', 'Your purchases, newest first, with logins (100 per page).'],
  ['GET', '/orders/{id}', 'One purchase, with its login.'],
];

const ERRORS = [
  ['401', 'missing_key / invalid_key', 'No key, or the key is wrong or revoked.'],
  ['403', 'key_pending', 'The admin hasn’t approved this key yet.'],
  ['402', 'insufficient_balance', 'Top up your wallet.'],
  ['400', 'out_of_stock', 'Not enough logs left for that quantity.'],
  ['404', 'not_found', 'The product or order doesn’t exist or isn’t for sale.'],
  ['429', 'rate_limited', 'More than 120 requests a minute.'],
];

export default async function DevelopersPage() {
  const [s, session] = await Promise.all([getSettings(), getSession()]);
  const base = `${process.env.SITE_URL ?? originFrom(await headers())}/api/v1`;
  const cta = session?.role === 'RESELLER' ? { href: '/reseller', label: 'Go to your API dashboard' } : session ? null : { href: '/api-signup', label: 'Get API access' };

  return (
    <div className="container-x min-w-0 space-y-10 overflow-x-clip py-12">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel p-8 sm:p-10">
        <div aria-hidden="true" className="auth-glow absolute inset-0" />
        <div className="relative max-w-2xl">
          <p className="eyebrow">Marketplace API</p>
          <h1 className="mt-2 font-display text-[clamp(32px,5vw,52px)] font-bold leading-tight text-white">Sell {s.name} products on your own website</h1>
          <p className="mt-4 text-soft">One API for every store on the marketplace. Top up a wallet, call the API, and get the logins back in the same response.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {cta && <Link href={cta.href} className="btn btn-primary">{cta.label} →</Link>}
            <a href="#quick-start" className="btn btn-ghost">Quick start</a>
          </div>
        </div>
      </section>

      <section id="quick-start" className="grid scroll-mt-20 grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        {[
          ['Create an API account', 'Sign up as a reseller (separate from a seller account).'],
          ['Top up your wallet', 'With Flutterwave or Paystack. Purchases are paid from it.'],
          ['Request a key', 'Say what it’s for. It works once the admin approves it.'],
          ['Call the API', 'List products, then POST an order to get the logins.'],
        ].map(([t, d], i) => (
          <div key={t} className="card p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent font-display font-bold text-white">{i + 1}</div>
            <h2 className="mt-3 font-semibold text-white">{t}</h2>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">Basics</h2>
        <div className="card space-y-3 p-6 text-sm text-soft">
          <p>Base URL: <code className="break-all font-mono text-white">{base}</code></p>
          <p>Send your key in a header: <code className="break-all font-mono text-white">Authorization: Bearer sk_live_…</code></p>
          <p>Prices are in naira. Every response has <code className="font-mono">"ok": true</code> or <code className="font-mono">"ok": false</code> with an <code className="font-mono">error</code> code and message. Limit: 120 requests a minute per key.</p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">Endpoints</h2>
        <div className="table-wrap">
          <table className="data-table min-w-[640px]">
            <thead><tr><th>Method</th><th>Path</th><th>What it does</th></tr></thead>
            <tbody>
              {ENDPOINTS.map(([m, p, d]) => (
                <tr key={m + p}>
                  <td><span className={`badge ${m === 'GET' ? 'bg-[#10294A] text-[#7DB8FF]' : 'bg-[#0F3B2C] text-success'}`}>{m}</span></td>
                  <td className="font-mono text-white">{p}</td>
                  <td className="text-soft">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <h2 className="font-display text-xl font-bold text-white">List products</h2>
          <Code>{`curl ${base}/products?in_stock=1 \\
  -H "Authorization: Bearer sk_live_YOUR_KEY"`}</Code>
          <Code>{`{
  "ok": true,
  "page": 1, "per_page": 100, "total": 1,
  "products": [{
    "id": "clx…",
    "title": "Instagram 5K fashion page",
    "platform": "Instagram",
    "category": { "id": "clc…", "name": "Instagram" },
    "store": { "name": "Divine Logs", "slug": "divine-logs" },
    "price": 15000, "currency": "NGN", "stock": 12
  }]
}`}</Code>
        </div>
        <div className="min-w-0 space-y-3">
          <h2 className="font-display text-xl font-bold text-white">Buy</h2>
          <Code>{`curl -X POST ${base}/orders \\
  -H "Authorization: Bearer sk_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"product_id": "clx…", "quantity": 1}'`}</Code>
          <Code>{`{
  "ok": true,
  "order": {
    "ids": ["cly…"], "product": "Instagram 5K fashion page",
    "store": "Divine Logs", "quantity": 1,
    "unit_price": 15000, "total": 15000, "currency": "NGN",
    "items": [{ "order_id": "cly…", "login": "page_one",
                "password": "••••", "details": "2FA: …" }]
  },
  "balance": 35000
}`}</Code>
        </div>
      </section>

      <section className="min-w-0 space-y-3">
        <h2 className="font-display text-xl font-bold text-white">JavaScript example</h2>
        <Code>{`const API = '${base}';
const headers = { Authorization: 'Bearer ' + process.env.MARKETPLACE_API_KEY, 'Content-Type': 'application/json' };

// Never call the API from the browser: keep your key on your server.
const { products } = await fetch(API + '/products?in_stock=1', { headers }).then((r) => r.json());

const res = await fetch(API + '/orders', {
  method: 'POST', headers,
  body: JSON.stringify({ product_id: products[0].id, quantity: 1 }),
}).then((r) => r.json());

if (!res.ok) throw new Error(res.error.message);
console.log(res.order.items); // [{ login, password, details }]`}</Code>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">Errors</h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Status</th><th>Code</th><th>Meaning</th></tr></thead>
            <tbody>
              {ERRORS.map(([st, c, d]) => (
                <tr key={c}><td className="font-mono text-white">{st}</td><td className="font-mono text-soft">{c}</td><td className="text-soft">{d}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">If an order fails, you are not charged. Each login is sold once and never to anyone else.</p>
      </section>
    </div>
  );
}
