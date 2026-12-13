import Link from 'next/link';
import DealControls from '@/components/DealControls';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { bulkPrice, createListing, deleteListing, editListing, toggleListing, startDeal, endDeal } from '@/app/actions/seller';
import Help from '@/components/Help';
import ActionForm from '@/components/ActionForm';
import ListingFields from '@/components/ListingFields';
import ListingThumb from '@/components/ListingThumb';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';
import ShareProduct from '@/components/ShareProduct';

export const metadata = { title: 'Listing pool' };
export const dynamic = 'force-dynamic';

const DEFAULT_PLATFORMS = ['Instagram', 'Facebook', 'TikTok', 'Twitter / X', 'Snapchat', 'Google Voice', 'TextNow', 'Gmail', 'Outlook', 'VPN', 'Telegram', 'WhatsApp'];

export default async function ListingsPage() {
  const { store } = await requireSeller();
  if (!features(store).live) return <><PageTitle title="Listing pool" /><Locked live={false} /></>;

  const [categories, listings] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }], select: { id: true, name: true, emoji: true } }),
    prisma.listing.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: 'desc' },
      include: { category: { select: { name: true, emoji: true } }, _count: { select: { credentials: { where: { status: 'AVAILABLE' } }, orders: true } } },
    }),
  ]);
  const platforms = Array.from(new Set([...DEFAULT_PLATFORMS, ...listings.map((l) => l.platform)]));

  return (
    <>
      <PageTitle title="Listing pool">
        Your products. Pick a category and platform, set a price, then add the logins in the <Link href="/dashboard/logs" className="font-semibold text-accent-text">logs pool</Link>. Each login is sold once, oldest first.
      </PageTitle>

      <Help
        open={listings.length === 0}
        steps={[
          'Create a product: pick a category, type the platform (e.g. Instagram), the name customers see and the price.',
          'Add a photo if you like. It makes your store look better.',
          <>Then go to the <Link href="/dashboard/logs" className="font-semibold text-accent-text">logs pool</Link> and add the logins for it. Customers can only buy when there’s stock.</>,
          'Click “Live” to hide a product without deleting it.',
        ]}
      />
      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">New product</h2>
        <ActionForm action={createListing} submit="Create product" pendingText="Creating…" compress="image" resetOnOk>
          <ListingFields categories={categories} platforms={platforms} idPrefix="new" />
        </ActionForm>
      </section>

      {listings.length > 1 && (
        <section className="card p-6">
          <h2 className="mb-1 text-lg font-semibold text-white">Change many prices at once</h2>
          <p className="mb-4 text-sm text-muted">e.g. raise everything by 10%, cut by ₦500, or set all Instagram products to one price.</p>
          <ActionForm action={bulkPrice} submit="Apply to prices" pendingText="Updating…" className="flex flex-wrap items-end gap-3" buttonClass="btn btn-primary">
            <div>
              <label htmlFor="bp-mode" className="label">How</label>
              <select id="bp-mode" name="mode" className="input">
                <option value="percent">Change by % (use minus to lower)</option>
                <option value="amount">Change by ₦ (use minus to lower)</option>
                <option value="set">Set every price to ₦</option>
              </select>
            </div>
            <div>
              <label htmlFor="bp-value" className="label">Number</label>
              <input id="bp-value" name="value" type="number" step="any" required placeholder="10" className="input w-32" />
            </div>
            <div className="min-w-[200px]">
              <label htmlFor="bp-cat" className="label">Which products</label>
              <select id="bp-cat" name="categoryId" className="input">
                <option value="">All my products</option>
                {categories.map((c) => <option key={c.id} value={c.id}>Only {c.emoji} {c.name}</option>)}
              </select>
            </div>
          </ActionForm>
        </section>
      )}

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Your products <span className="text-sm font-normal text-muted">({listings.length})</span></h2>
        {listings.length ? (
          <ul className="space-y-3">
            {listings.map((l) => (
              <li key={l.id} className="rounded-2xl border border-line bg-panel2/50 p-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-line">
                    <ListingThumb id={l.id} imageAt={l.imageAt} platform={l.platform} categoryId={l.categoryId} className="text-base" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-white">{l.title}</div>
                    <div className="text-sm text-muted">
                      {l.category ? `${l.category.emoji} ${l.category.name} · ` : ''}{l.platform} · {naira(l.price)}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-xs">
                      <span className={`badge ${!l._count.credentials ? 'bg-[#3A1520] text-danger' : l._count.credentials <= store.lowStockAt ? 'bg-[#3D2E0A] text-warn' : 'bg-[#0F3B2C] text-success'}`}>
                        {l._count.credentials ? `${l._count.credentials} in stock${l._count.credentials <= store.lowStockAt ? ' · low' : ''}` : 'Sold out'}
                      </span>
                      <span className="badge bg-line text-soft">{l._count.orders} sold</span>
                      {l.hiddenByAdmin && <span className="badge bg-[#3A1520] text-danger">Hidden by admin</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/dashboard/logs?listing=${l.id}`} className="btn btn-ghost btn-sm">Add logs</Link>
                    {l.active && !l.hiddenByAdmin && (
                      <ShareProduct
                        listingId={l.id}
                        title={l.title}
                        price={naira(l.price)}
                        url={store.customDomain ? `https://${store.customDomain}/p/${l.id}` : `${(process.env.SITE_URL ?? 'https://resellersmarketplace.store').replace(/\/$/, '')}/s/${store.slug}/p/${l.id}`}
                        label="Share to Status"
                      />
                    )}
                    <DealControls id={l.id} percent={l.dealPercent} endsAt={l.dealEndsAt} start={startDeal} end={endDeal} />
                    <form action={toggleListing}>
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="active" value={String(!l.active)} />
                      <SubmitButton className={`badge cursor-pointer px-3 py-2 ${l.active ? 'bg-[#0F3B2C] text-success' : 'bg-line text-soft'}`} pendingText="…">
                        {l.active ? 'Live' : 'Hidden'}
                      </SubmitButton>
                    </form>
                  </div>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-accent-text">Edit</summary>
                  <div className="mt-4 space-y-4">
                    <ActionForm action={editListing} submit="Save changes" compress="image">
                      <input type="hidden" name="id" value={l.id} />
                      <ListingFields
                        categories={categories}
                        platforms={platforms}
                        idPrefix={`e-${l.id}`}
                        value={{ categoryId: l.categoryId, platform: l.platform, title: l.title, description: l.description, price: l.price / 100 }}
                      />
                      <div className="flex flex-wrap gap-5 text-sm text-soft">
                        <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={l.active} className="accent-accent" /> Visible to customers</label>
                        {l.imageAt && <label className="flex items-center gap-2"><input type="checkbox" name="removeImage" className="accent-accent" /> Remove photo</label>}
                      </div>
                    </ActionForm>
                    <form action={deleteListing}>
                      <input type="hidden" name="id" value={l.id} />
                      <SubmitButton className="btn btn-danger btn-sm" pendingText="Deleting…">
                        {l._count.orders ? 'Remove (keeps sales history)' : 'Delete product'}
                      </SubmitButton>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No products yet. Create your first one above.</p>
        )}
      </section>
    </>
  );
}
