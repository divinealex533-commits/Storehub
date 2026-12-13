import Link from 'next/link';
import type { ReactNode } from 'react';
import { naira } from '@/lib/format';
import CopyButton from './CopyButton';
import CredentialsBox, { type CredentialLine } from './CredentialsBox';
import ListingThumb from './ListingThumb';

/** The short reference customers quote to support. */
export const orderRef = (id: string) => `RM-${id.slice(-12).toUpperCase()}`;

export type OrderStatus = 'DELIVERED' | 'REPLACED' | 'REFUNDED' | 'REPORTED';

const STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  DELIVERED: { label: 'COMPLETED', cls: 'bg-[#0F3B2C] text-[#4ADE80]' },
  REPLACED: { label: 'REPLACED', cls: 'bg-[#10294A] text-[#7DB8FF]' },
  REFUNDED: { label: 'REFUNDED', cls: 'bg-line text-soft' },
  REPORTED: { label: 'REPORTED', cls: 'bg-[#3D2E0A] text-warn' },
};

const fmt = (d: Date) =>
  `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Africa/Lagos' })} · ${d
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' })
    .replace(' ', '')
    .toLowerCase()}`;

/** One order, laid out like a receipt: product, summary, credentials (copy / download), then help. */
export default function OrderView({
  order,
  status,
  lines,
  back,
  source,
  storeName,
  children,
}: {
  order: { id: string; createdAt: Date; amount: number; listing: { id: string; title: string; platform: string; imageAt: Date | null; categoryId: string | null } };
  status: OrderStatus;
  lines: CredentialLine[];
  back: { href: string; label: string };
  source: string;
  storeName?: string;
  children?: ReactNode;
}) {
  const ref = orderRef(order.id);
  const st = STATUS[status];
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-semibold text-accent-text">‹ {back.label}</Link>

      <header className="flex items-start gap-4">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-white/80 shadow-lg">
          <ListingThumb id={order.listing.id} imageAt={order.listing.imageAt} platform={order.listing.platform} categoryId={order.listing.categoryId} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold leading-snug text-white sm:text-2xl">{order.listing.title}</h1>
          <div className="mt-2 flex items-center gap-1">
            <span className="break-all font-mono text-sm text-soft">{ref}</span>
            <CopyButton value={ref} label="Order reference" />
          </div>
        </div>
      </header>

      <section className="card divide-y divide-line p-5 sm:p-6">
        <div className="flex items-center justify-between pb-4">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Status</span>
          <span className={`rounded-full px-4 py-1.5 text-xs font-bold tracking-[0.12em] ${st.cls}`}>{st.label}</span>
        </div>
        <dl className="space-y-3 py-4 text-[15px]">
          <div className="flex justify-between gap-4"><dt className="text-muted">Quantity</dt><dd className="font-semibold text-white">1</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">Unit price</dt><dd className="text-white">{naira(order.amount)}</dd></div>
        </dl>
        <dl className="space-y-3 pt-4 text-[15px]">
          <div className="flex justify-between gap-4"><dt className="font-display text-lg font-bold text-white">Total</dt><dd className="font-display text-lg font-bold text-white">{naira(order.amount)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">Placed</dt><dd className="text-right text-soft">{fmt(order.createdAt)}</dd></div>
          {storeName && <div className="flex justify-between gap-4"><dt className="text-muted">Store</dt><dd className="truncate text-right text-soft">{storeName}</dd></div>}
          <div className="flex justify-between gap-4"><dt className="text-muted">Source</dt><dd className="font-semibold text-white">{source}</dd></div>
        </dl>
      </section>

      {status === 'REFUNDED' ? (
        <section className="card p-5 text-sm text-soft">This order was refunded to your wallet, so its login is no longer shown.</section>
      ) : (
        <CredentialsBox lines={lines} filename={`${order.listing.platform}-${ref}`} />
      )}

      {children}
    </div>
  );
}
