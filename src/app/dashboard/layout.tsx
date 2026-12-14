import type { ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import AnnouncementBar from '@/components/AnnouncementBar';
import { liveAnnouncements } from '@/lib/announcements';
import type { NavItem } from '@/components/SideNav';
import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { features, PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';

export const metadata = { title: { default: 'Dashboard', template: '%s · Dashboard' } };

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, store } = await requireSeller();
  const f = features(store);
  const [s, withdrawals, reports, problems, unreadChats] = await Promise.all([
    getSettings(),
    prisma.withdrawal.count({ where: { storeId: store.id, status: 'PENDING' } }),
    prisma.report.count({ where: { storeId: store.id, dismissed: false, ...(store.reportsClearedAt ? { createdAt: { gt: store.reportsClearedAt } } : {}) } }),
    prisma.orderProblem.count({ where: { storeId: store.id, status: { in: ['OPEN', 'DECLINED', 'ESCALATED'] } } }),
    prisma.buyerChat.count({ where: { storeId: store.id, sellerUnread: { gt: 0 } } }),
  ]);
  const items: NavItem[] = [
    { href: '/dashboard', label: 'Overview', icon: '🏠', exact: true },
    { href: '/dashboard/subscribe', label: 'My plan', icon: '💳' },
    { href: '/dashboard/listings', label: 'Listing pool', icon: '🏷️', locked: !f.live },
    { href: '/dashboard/logs', label: 'Logs pool', icon: '🔑', locked: !f.live },
    { href: '/dashboard/orders', label: 'Orders', icon: '🧾', locked: !f.live },
    { href: '/dashboard/messages', label: 'Buyer messages', icon: '💬', badge: unreadChats },
    { href: '/dashboard/problems', label: 'Bad log reports', icon: '⚠️', badge: problems },
    { href: '/dashboard/earnings', label: 'Earnings & withdrawals', icon: '💰', badge: withdrawals },
    { href: '/dashboard/customers', label: 'Users pool', icon: '👥', locked: !f.live },
    { href: '/dashboard/reviews', label: 'Reviews', icon: '⭐', locked: !f.live },
    { href: '/dashboard/reports', label: 'Reports', icon: '🚩', badge: store.reportBlocked ? 1 : reports },
    { href: '/dashboard/coupons', label: 'Coupons', icon: '🎟️', locked: !f.coupons },
    { href: '/dashboard/analytics', label: 'Analytics', icon: '📈', locked: !f.analytics },
    { href: '/dashboard/api', label: 'Reseller API', icon: '🧩', locked: !f.api },
    { href: '/dashboard/chat', label: 'Sellers chat', icon: '💬', locked: !f.live },
    { href: '/dashboard/domain', label: 'Domain', icon: '🌐' },
    { href: '/dashboard/verify', label: store.verified ? 'Verified ✔' : 'Get verified', icon: '✔️' },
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
      <div className="overflow-hidden rounded-2xl empty:hidden"><AnnouncementBar items={await liveAnnouncements('SELLERS')} /></div>
      {children}
    </AppShell>
  );
}
