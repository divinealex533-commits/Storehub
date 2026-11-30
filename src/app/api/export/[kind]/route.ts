import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const cell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : String(v ?? '');
  // Quote every cell; stop spreadsheet apps treating a cell as a formula
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n');
const ngn = (kobo: number) => (kobo / 100).toFixed(2);

/** CSV downloads for a seller (their own store) or the admin (whole site): orders, customers. Passwords are never included. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const session = await getSession();
  if (!session) return new NextResponse('Log in first.', { status: 401 });
  const admin = session.role === 'ADMIN';
  const store = admin ? null : await prisma.store.findUnique({ where: { ownerId: session.uid }, select: { id: true, slug: true } });
  if (!admin && !store) return new NextResponse('Not found', { status: 404 });
  const scope = store ? { storeId: store.id } : {};
  const { kind } = await params;
  let body: string;

  if (kind === 'orders') {
    const orders = await prisma.order.findMany({
      where: scope,
      orderBy: { createdAt: 'desc' },
      take: 50_000,
      include: { listing: { select: { title: true, platform: true } }, customer: { select: { name: true, email: true } }, credential: { select: { login: true } }, store: { select: { name: true } } },
    });
    body = csv([
      ['Date', ...(admin ? ['Store'] : []), 'Product', 'Platform', 'Customer', 'Email', 'Login sold', 'Price (NGN)', 'Commission (NGN)', 'Seller earns (NGN)', 'Source'],
      ...orders.map((o) => [o.createdAt, ...(admin ? [o.store.name] : []), o.listing.title, o.listing.platform, o.customer.name, o.customer.email, o.credential.login, ngn(o.amount), ngn(o.commission), ngn(o.sellerAmount), o.source]),
    ]);
  } else if (kind === 'customers') {
    const customers = await prisma.customer.findMany({
      where: scope,
      orderBy: { createdAt: 'desc' },
      take: 50_000,
      include: { _count: { select: { orders: true, referrals: true } }, store: { select: { name: true } } },
    });
    body = csv([
      ['Joined', ...(admin ? ['Store'] : []), 'Name', 'Email', 'Wallet (NGN)', 'Orders', 'Referrals', 'Blocked'],
      ...customers.map((c) => [c.createdAt, ...(admin ? [c.store.name] : []), c.name, c.email, ngn(c.balance), c._count.orders, c._count.referrals, c.banned ? 'yes' : 'no']),
    ]);
  } else {
    return new NextResponse('Not found', { status: 404 });
  }

  const name = `${store?.slug ?? 'all-stores'}-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse('﻿' + body, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
}
