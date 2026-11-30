# StoreHub — seller-subscription marketplace

Sellers pay a plan, get their own store with a dashboard, logs pool, listing pool and users pool,
appear on the main marketplace, and chat with other sellers. You (the admin) oversee everything.

## Plans

| Plan | Price (default) | What the store gets |
|---|---|---|
| **Monthly** | ₦15,000 / 30 days | Own store (site link or own domain), dashboard, listing pool, add & manage logs pool, users pool, orders (customer pays by transfer, seller confirms), sellers chat |
| **3 Months** | ₦40,000 / 90 days | Everything above + full storefront (hero, search, categories), customer wallets (top up once, buy instantly), referral system, wallet adjustments |
| **Yearly** | ₦120,000 / 365 days | Everything above + custom theme (logo, brand colour, banner, announcement), coupons, sales analytics, reseller API, best-sellers row, featured first on the marketplace, PRO badge |

**Commission:** on every plan you earn **10%** of each item a seller's customers buy. It is added to the seller's
*Commission* balance automatically; they pay it by transfer + receipt and you approve it in **Admin → Commissions**
(which also lists who owes what, with a WhatsApp reminder button). The % is editable in Settings.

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

**Customers** sign up on each store separately (each store has its own users pool). Monthly stores:
Buy → logs are held 45 min → customer transfers to the seller's bank and uploads a receipt → seller
confirms in **Orders** → logs appear in *My account*. 3-Month/Yearly stores: customers top up their
wallet (seller confirms in **Wallet top-ups**), then every purchase is delivered instantly.

**Admin dashboard** (`/admin`): overview (subscription income, active stores by plan, sales, plans
ending soon), Subscriptions, Sellers & stores (change plan, add days, feature, suspend, ban),
Domains, Products & logs (see every store's products, hide any), Orders, Sellers chat (join, message
sellers privately, remove messages), Categories, Bank accounts, Settings.

## Setup (Vercel + Neon)

1. Create a Postgres database (Neon) and copy its connection string.
2. Import this repo in Vercel and add the variables from `.env.example`
   (`DATABASE_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SITE_URL`, `MAIN_DOMAIN`).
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
