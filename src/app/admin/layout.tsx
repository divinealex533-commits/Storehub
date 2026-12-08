import type { ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import type { NavItem } from '@/components/SideNav';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';

export const metadata = { title: { default: 'Admin', template: '%s · Admin' } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const [s, subs, domains, withdrawals, blocked, keyRequests, problems] = await Promise.all([
    getSettings(),
    prisma.subscription.count({ where: { status: 'PENDING' } }),
    prisma.domainRequest.count({ where: { status: { in: ['REQUESTED', 'PURCHASED'] } } }),
    prisma.withdrawal.count({ where: { status: 'PENDING' } }),
    prisma.store.count({ where: { reportBlocked: true } }),
    prisma.apiKey.count({ where: { approved: false, rejectedAt: null, revokedAt: null } }),
    prisma.orderProblem.count({ where: { status: 'ESCALATED' } }),
  ]);
  const items: NavItem[] = [
    { href: '/admin', label: 'Overview', icon: '🏠', exact: true },
    { href: '/admin/subscriptions', label: 'Subscriptions', icon: '💳', badge: subs },
    { href: '/admin/withdrawals', label: 'Withdrawals', icon: '💸', badge: withdrawals },
    { href: '/admin/payments', label: 'Payment recovery', icon: '💳' },
    { href: '/admin/supplier', label: 'Supplier (YoungPG)', icon: '🔗' },
    { href: '/admin/problems', label: 'Bad log reports', icon: '⚠️', badge: problems },
    { href: '/admin/reports', label: 'Reports', icon: '🚩', badge: blocked },
    { href: '/admin/sellers', label: 'Sellers & stores', icon: '🏪' },
    { href: '/admin/domains', label: 'Domains', icon: '🌐', badge: domains },
    { href: '/admin/products', label: 'Products & logs', icon: '🔑' },
    { href: '/admin/orders', label: 'Orders', icon: '🧾' },
    { href: '/admin/api', label: 'Marketplace API', icon: '🧩', badge: keyRequests },
    { href: '/admin/chat', label: 'Sellers chat', icon: '💬' },
    { href: '/admin/activity', label: 'Activity log', icon: '📜' },
    { href: '/admin/categories', label: 'Categories', icon: '🏷️' },
    { href: '/admin/bank-accounts', label: 'Bank accounts', icon: '🏦' },
    { href: '/admin/security', label: 'Security', icon: '🔐', badge: admin.totpEnabled ? 0 : 1 },
    { href: '/admin/settings', label: 'Settings', icon: '⚙️' },
  ];
  return (
    <AppShell items={items} title={admin.name} subtitle={admin.email} siteName={s.name} homeHref="/admin" badge={<span className="badge bg-accent text-white">Admin</span>}>
      {children}
    </AppShell>
  );
}
