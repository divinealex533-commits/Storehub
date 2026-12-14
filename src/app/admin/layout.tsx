import type { ReactNode } from 'react';
import { scheduleWeeklyReport } from '@/lib/weeklyReport';
import AppShell from '@/components/AppShell';
import type { NavItem } from '@/components/SideNav';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { supplierState } from '@/lib/supplier';

export const metadata = { title: { default: 'Admin', template: '%s · Admin' } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  scheduleWeeklyReport();
  const [s, subs, domains, withdrawals, blocked, keyRequests, problems, ypg, siteErrors, verifyWaiting] = await Promise.all([
    getSettings(),
    prisma.subscription.count({ where: { status: 'PENDING' } }),
    prisma.domainRequest.count({ where: { status: { in: ['REQUESTED', 'PURCHASED'] } } }),
    prisma.withdrawal.count({ where: { status: 'PENDING' } }),
    prisma.store.count({ where: { reportBlocked: true } }),
    prisma.apiKey.count({ where: { approved: false, rejectedAt: null, revokedAt: null } }),
    prisma.orderProblem.count({ where: { status: 'ESCALATED' } }),
    supplierState(),
    prisma.activity.count({ where: { action: 'site.error', detail: { not: { contains: 'fixed itself' } }, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
    prisma.verification.count({ where: { status: 'PENDING' } }),
  ]);
  const ypgLow = ypg.lastBalance !== undefined && ypg.lastBalance < s.supplierLowBalance * 100 ? 1 : 0;
  const items: NavItem[] = [
    { href: '/admin', label: 'Overview', icon: '🏠', exact: true, group: 'Dashboard' },
    { href: '/admin/health', label: 'Site checker', icon: '🩺', badge: siteErrors, group: 'Dashboard' },
    { href: '/admin/announcements', label: 'Announcements', icon: '📢', group: 'Dashboard' },
    { href: '/admin/activity', label: 'Activity log', icon: '📜', group: 'Dashboard' },
    { href: '/admin/subscriptions', label: 'Subscriptions', icon: '💳', badge: subs, group: 'Money' },
    { href: '/admin/withdrawals', label: 'Withdrawals', icon: '💸', badge: withdrawals, group: 'Money' },
    { href: '/admin/payments', label: 'Payment recovery', icon: '🛟', group: 'Money' },
    { href: '/admin/bank-accounts', label: 'Bank accounts', icon: '🏦', group: 'Money' },
    { href: '/admin/sellers', label: 'Sellers & stores', icon: '🏪', group: 'Stores' },
    { href: '/admin/customers', label: 'Customers', icon: '👥', group: 'Stores' },
    { href: '/admin/messages', label: 'Buyer messages', icon: '💬', group: 'Stores' },
    { href: '/admin/verification', label: 'Verified sellers', icon: '✔️', badge: verifyWaiting, group: 'Stores' },
    { href: '/admin/domains', label: 'Domains', icon: '🌐', badge: domains, group: 'Stores' },
    { href: '/admin/reports', label: 'Store reports', icon: '🚩', badge: blocked, group: 'Stores' },
    { href: '/admin/problems', label: 'Bad log reports', icon: '⚠️', badge: problems, group: 'Stores' },
    { href: '/admin/chat', label: 'Sellers chat', icon: '💬', group: 'Stores' },
    { href: '/admin/products', label: 'Products & logs', icon: '🔑', group: 'Products' },
    { href: '/admin/orders', label: 'Orders', icon: '🧾', group: 'Products' },
    { href: '/admin/supplier', label: 'Supplier (YoungPG)', icon: '🔗', badge: ypgLow, group: 'Products' },
    { href: '/admin/categories', label: 'Categories', icon: '🏷️', group: 'Products' },
    { href: '/admin/api', label: 'Marketplace API', icon: '🧩', badge: keyRequests, group: 'Products' },
    { href: '/admin/security', label: 'Security', icon: '🔐', badge: admin.totpEnabled ? 0 : 1, group: 'Site' },
    { href: '/admin/settings', label: 'Settings', icon: '⚙️', group: 'Site' },
  ];
  return (
    <AppShell items={items} title={admin.name} subtitle={admin.email} siteName={s.name} homeHref="/admin" badge={<span className="badge bg-accent text-white">Admin</span>}>
      {children}
    </AppShell>
  );
}
