import type { ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import type { NavItem } from '@/components/SideNav';
import { requireReseller } from '@/lib/auth';
import { naira } from '@/lib/format';
import { getSettings } from '@/lib/settings';

export const metadata = { title: { default: 'API dashboard', template: '%s · API' } };

const items: NavItem[] = [
  { href: '/reseller', label: 'Wallet & keys', icon: '🔐', exact: true },
  { href: '/reseller/orders', label: 'My purchases', icon: '🧾' },
  { href: '/developers', label: 'API docs', icon: '📘' },
];

export default async function ResellerLayout({ children }: { children: ReactNode }) {
  const [user, s] = await Promise.all([requireReseller(), getSettings()]);
  return (
    <AppShell items={items} title={user.name} subtitle={user.email} siteName={s.name} homeHref="/reseller" badge={<span className="badge bg-[#0F3B2C] text-success">{naira(user.balance)}</span>}>
      {children}
    </AppShell>
  );
}
