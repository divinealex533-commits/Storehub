'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';

/** ❤️ Save / unsave a product. Saved products get a phone alert when the price drops or a deal starts. */
export async function toggleWishlist(fd: FormData) {
  const store = await prisma.store.findUnique({ where: { id: String(fd.get('storeId') ?? '') }, select: { id: true, slug: true } });
  if (!store) redirect('/');
  const base = String(fd.get('base') ?? '') === '' ? '' : `/s/${store.slug}`;
  const listingId = String(fd.get('listingId') ?? '');
  const back = `${base}/p/${listingId}`;
  const customer = await getCustomer(store.id);
  if (!customer) redirect(`${base}/login?next=${encodeURIComponent(back)}`);
  const listing = await prisma.listing.findFirst({ where: { id: listingId, storeId: store.id }, select: { id: true } });
  if (listing) {
    const where = { customerId_listingId: { customerId: customer.id, listingId } };
    const have = await prisma.wishlist.findUnique({ where, select: { id: true } });
    if (have) await prisma.wishlist.delete({ where });
    else if ((await prisma.wishlist.count({ where: { customerId: customer.id } })) < 100) await prisma.wishlist.create({ data: { customerId: customer.id, listingId } });
  }
  revalidatePath(back);
  redirect(back);
}

/** Remove from the Saved tab in My account. */
export async function removeSaved(fd: FormData) {
  const store = await prisma.store.findUnique({ where: { id: String(fd.get('storeId') ?? '') }, select: { id: true, slug: true } });
  if (!store) redirect('/');
  const base = String(fd.get('base') ?? '') === '' ? '' : `/s/${store.slug}`;
  const customer = await getCustomer(store.id);
  if (customer) await prisma.wishlist.deleteMany({ where: { customerId: customer.id, listingId: String(fd.get('listingId') ?? '') } });
  redirect(`${base}/account?tab=saved`);
}
