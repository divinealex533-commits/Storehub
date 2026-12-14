import { after } from 'next/server';
import { prisma } from './db';
import { getSettings } from './settings';
import { naira } from './format';
import { notifyAdmins } from './push';
import { supplierState } from './supplier';

const LAGOS_OFFSET_MS = 60 * 60_000; // UTC+1, no daylight saving

/** Start (UTC) of the Monday 00:00 Lagos time of the week containing `d`. */
function weekStart(d: Date) {
  const lagos = new Date(d.getTime() + LAGOS_OFFSET_MS);
  const day = (lagos.getUTCDay() + 6) % 7; // Monday = 0
  const monday = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() - day);
  return new Date(monday - LAGOS_OFFSET_MS);
}

export type WeeklyReport = { from: Date; to: Date; income: number; plans: number; commission: number; markup: number; sales: number; gmv: number; newSellers: number; newBuyers: number; ypg: number | null };

/** Numbers for the week [from, to). */
export async function weeklyNumbers(from: Date, to: Date): Promise<WeeklyReport> {
  const range = { gte: from, lt: to };
  const [s, subs, orders, newSellers, newBuyers, st] = await Promise.all([
    getSettings(),
    prisma.subscription.aggregate({ where: { status: 'APPROVED', reviewedAt: range }, _sum: { amount: true } }),
    prisma.order.findMany({ where: { createdAt: range }, select: { amount: true, commission: true, listing: { select: { supplier: true } } } }),
    prisma.store.count({ where: { createdAt: range } }),
    prisma.customer.count({ where: { createdAt: range, resellerId: null, walletOwnerId: null } }),
    supplierState(),
  ]);
  const plans = subs._sum.amount ?? 0;
  const commission = orders.reduce((a, o) => a + o.commission, 0);
  const markup = orders.filter((o) => o.listing.supplier).length * s.supplierMarkup * 100;
  return {
    from,
    to,
    plans,
    commission,
    markup,
    income: plans + commission + markup,
    sales: orders.length,
    gmv: orders.reduce((a, o) => a + o.amount, 0),
    newSellers,
    newBuyers,
    ypg: st.lastBalance ?? null,
  };
}

export function reportText(r: WeeklyReport) {
  return `${naira(r.income)} earned · ${r.sales} sale${r.sales === 1 ? '' : 's'} (${naira(r.gmv)}) · ${r.newSellers} new seller${r.newSellers === 1 ? '' : 's'} · ${r.newBuyers} new buyer${r.newBuyers === 1 ? '' : 's'}${r.ypg !== null ? ` · YoungPG ${naira(r.ypg)} left` : ''}`;
}

/** Sends last week's report to the admin's phone now (also used by the "send now" button). */
export async function sendWeeklyReport(now = new Date()) {
  const to = weekStart(now);
  const from = new Date(to.getTime() - 7 * 86_400_000);
  const r = await weeklyNumbers(from, to);
  notifyAdmins({ title: '📊 Your weekly report', body: reportText(r), url: '/admin', tag: 'weekly-report' });
  await prisma.activity.create({ data: { actor: 'system', actorName: 'Weekly report', action: 'report.weekly', detail: `Week of ${from.toISOString().slice(0, 10)}: ${reportText(r)}`.slice(0, 300) } }).catch(() => undefined);
  return r;
}

let checkedWeek = '';

/**
 * Called on page visits: from Monday 8am (Lagos) the first visit of the week sends the report once.
 * A unique database row is the lock, so it's never sent twice even with many visitors at once.
 */
export function scheduleWeeklyReport() {
  const now = new Date();
  const start = weekStart(now);
  const key = start.toISOString().slice(0, 10);
  if (checkedWeek === key) return;
  if (now.getTime() < start.getTime() + 8 * 3_600_000) return; // before Monday 8am
  try {
    after(async () => {
      try {
        const r = await prisma.setting.createMany({ data: [{ key: `report:weekly:${key}`, value: new Date().toISOString() }], skipDuplicates: true });
        checkedWeek = key;
        if (r.count === 1) await sendWeeklyReport(now);
      } catch {
        // try again on the next visit
      }
    });
  } catch {
    // not inside a request
  }
}
