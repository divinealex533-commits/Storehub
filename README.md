# Resellers Marketplace — seller-subscription marketplace

Sellers pay a plan, get their own store with a dashboard, logs pool, listing pool and users pool,
appear on the main marketplace, and chat with other sellers. You (the admin) oversee everything.

## Plans

| Plan | Price (default) | What the store gets |
|---|---|---|
| **Monthly** | ₦15,000 / 30 days | Own store (site link or own domain), dashboard, listing pool, add & manage logs pool, users pool, online checkout (Flutterwave/Paystack), earnings & withdrawals, reviews, sellers chat |
| **3 Months** | ₦40,000 / 90 days | Everything above + full storefront (hero, search, categories), customer wallets (top up once, buy instantly), referral system, wallet adjustments |
| **Yearly** | ₦120,000 / 365 days | Everything above + custom theme (logo, brand colour, banner, announcement), coupons, sales analytics, reseller API, best-sellers row, featured first on the marketplace, PRO badge |

**Money flow:** customers pay online with **Flutterwave or Paystack** (or their store wallet, which they top up
the same way). The money lands in your gateway account. For every item sold you keep **10%** and the rest goes to
the seller's **balance** automatically. Sellers ask for a **withdrawal**; you send it to their bank and click
*Mark as paid* in **Admin → Withdrawals** (rejecting returns it to their balance).

**Reports:** customers can report a store. At **10 reports** the store is paused until the seller pays a
**₦5,000 fee** (online, or from their balance); then it reopens and the count starts again. You can remove unfair
reports or waive the fee in **Admin → Reports**. Commission %, report limit, fee and minimum withdrawal are all in
**Admin → Settings**.

Prices can be changed in **Admin → Settings**. When a plan ends the store closes automatically
(products disappear from the marketplace) until the seller renews; renewing adds time on top.

## How it works

**Seller:** signs up (name, store name, WhatsApp, password) → **My plan**: picks a plan, transfers to
your bank account, uploads the receipt → you approve in **Admin → Subscriptions** → store opens.
Then: **Listing pool** (create products with category, platform, price, photo) → **Logs pool**
(add logins one by one or paste hundreds: `login:password:details`, same as DeeDee's Marketplace).

**Domain:** in **Domain** the seller chooses *site's domain* (`/s/their-store`) or *own domain*. For their
own domain they send a request and text you on WhatsApp. You buy it, set DNS
(A `@` → `76.76.21.21`, CNAME `www` → `cname.vercel-dns.com`), add it in Vercel → Domains (or set
`VERCEL_TOKEN` so it happens automatically), and mark it **Connected** in **Admin → Domains**.
The store then shows at the root of that domain.

**Customers** sign up on each store separately (each store has its own users pool). Buy → logs are held for
30 minutes → pay with Flutterwave or Paystack → logs appear in *My account* instantly. On 3-Month/Yearly stores
they can also top up a wallet and buy in one tap. They can rate products they bought and report a store.

**Sellers also get:** a setup guide with progress, a "How this page works" tip on each page, low-stock warnings,
bulk price changes, reviews, CSV downloads of orders and customers, and the option to hide sold-out products.

**Payment webhooks** (so payments complete even if the customer closes the page): Paystack →
`https://YOUR-SITE/api/pay/webhook/paystack`; Flutterwave → `https://YOUR-SITE/api/pay/webhook/flutterwave`
with the secret hash set to `FLW_SECRET_HASH`.

**Admin dashboard** (`/admin`): overview with charts (your income per day, store sales, new sellers), plans
ending soon with WhatsApp *Remind* buttons, Subscriptions, Withdrawals, Reports, Sellers & stores (change plan,
add days, feature, suspend, ban, balances), Domains, Products & logs, Orders (CSV), Sellers chat, **Activity log**
(everything sellers, customers and you do), Categories, Bank accounts, Settings.

## Setup (Vercel + Neon)

1. Create a Postgres database (Neon) and copy its connection string.
2. Import this repo in Vercel and add the variables from `.env.example`
   (`DATABASE_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SITE_URL`, `MAIN_DOMAIN`,
   `FLW_SECRET_KEY`, `FLW_SECRET_HASH`, `PAYSTACK_SECRET_KEY`).
3. Deploy. Each build creates/updates the tables and your admin account automatically.
4. Log in at `/login` with the admin email → **Bank accounts** (where sellers pay) → **Settings**
   (your WhatsApp number, prices) → **Categories** (starter ones are added for you).

Local: `npm install`, copy `.env.example` to `.env`, `npm run db:push && npm run db:seed && npm run dev`.

## Reseller API (Yearly stores)

Customers create keys in *My account → API*. `Authorization: Bearer shk_…`

- `GET /api/store/v1/products` — products, price (₦), stock
- `GET /api/store/v1/balance` — wallet balance
- `POST /api/store/v1/orders` — `{"productId":"…","quantity":1,"coupon":"OPTIONAL"}` → logins
- `GET /api/store/v1/orders` — last 50 orders with logins

Built with Next.js 15, Prisma, Postgres, Tailwind. Money is stored in kobo; logs are AES-256-GCM encrypted.
