import type { ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import type { NavItem } from '@/components/SideNav';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { features, PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';

export const metadata = { title: { default: 'Dashboard', template: '%s · Dashboard' } };

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, store } = await requireSeller();
  const f = features(store);
  const [s, checkouts, deposits] = await Promise.all([
    getSettings(),
    prisma.checkout.count({ where: { storeId: store.id, status: 'UNDER_REVIEW' } }),
    prisma.deposit.count({ where: { storeId: store.id, status: 'PENDING' } }),
  ]);
  const items: NavItem[] = [
    { href: '/dashboard', label: 'Overview', icon: '🏠', exact: true },
    { href: '/dashboard/subscribe', label: 'My plan', icon: '💳' },
    { href: '/dashboard/commission', label: 'Commission', icon: '🧮', badge: store.commissionOwed > 0 ? 1 : 0 },
    { href: '/dashboard/listings', label: 'Listing pool', icon: '🏷️', locked: !f.live },
    { href: '/dashboard/logs', label: 'Logs pool', icon: '🔑', locked: !f.live },
    { href: '/dashboard/orders', label: 'Orders', icon: '🧾', locked: !f.live, badge: checkouts },
    { href: '/dashboard/customers', label: 'Users pool', icon: '👥', locked: !f.live },
    { href: '/dashboard/deposits', label: 'Wallet top-ups', icon: '💵', locked: !f.wallet, badge: deposits },
    { href: '/dashboard/coupons', label: 'Coupons', icon: '🎟️', locked: !f.coupons },
    { href: '/dashboard/analytics', label: 'Analytics', icon: '📈', locked: !f.analytics },
    { href: '/dashboard/api', label: 'Reseller API', icon: '🧩', locked: !f.api },
    { href: '/dashboard/chat', label: 'Sellers chat', icon: '💬', locked: !f.live },
    { href: '/dashboard/domain', label: 'Domain', icon: '🌐' },
    { href: '/dashboard/store', label: 'Store settings', icon: '⚙️' },
  ];
  return (
    <AppShell
      items={items}
      title={store.name}
      subtitle={user.name}
      siteName={s.name}
      homeHref="/dashboard"
      badge={
        <span className={`badge ${f.live ? 'bg-[#0F3B2C] text-success' : 'bg-[#3D2E0A] text-warn'}`}>
          {f.live && store.plan ? PLANS[store.plan].name : 'Inactive'}
        </span>
      }
    >
      {children}
    </AppShell>
  );
}
