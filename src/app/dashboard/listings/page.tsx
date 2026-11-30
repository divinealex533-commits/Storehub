import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { naira } from '@/lib/format';
import { features } from '@/lib/plans';
import { createListing, deleteListing, editListing, toggleListing } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import ListingFields from '@/components/ListingFields';
import ListingThumb from '@/components/ListingThumb';
import Locked from '@/components/Locked';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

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

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">New product</h2>
        <ActionForm action={createListing} submit="Create product" pendingText="Creating…" compress="image" resetOnOk>
          <ListingFields categories={categories} platforms={platforms} idPrefix="new" />
        </ActionForm>
      </section>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Your products <span className="text-sm font-normal text-muted">({listings.length})</span></h2>
        {listings.length ? (
          <ul className="space-y-3">
            {listings.map((l) => (
              <li key={l.id} className="rounded-2xl border border-line bg-panel2/50 p-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-line">
                    <ListingThumb id={l.id} imageAt={l.imageAt} platform={l.platform} className="text-base" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-white">{l.title}</div>
                    <div className="text-sm text-muted">
                      {l.category ? `${l.category.emoji} ${l.category.name} · ` : ''}{l.platform} · {naira(l.price)}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-xs">
                      <span className={`badge ${l._count.credentials ? 'bg-[#0F3B2C] text-success' : 'bg-[#3A1520] text-danger'}`}>{l._count.credentials} in stock</span>
                      <span className="badge bg-line text-soft">{l._count.orders} sold</span>
                      {l.hiddenByAdmin && <span className="badge bg-[#3A1520] text-danger">Hidden by admin</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/dashboard/logs?listing=${l.id}`} className="btn btn-ghost btn-sm">Add logs</Link>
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
