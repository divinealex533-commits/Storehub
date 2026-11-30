import { prisma } from './db';
import { logActivity } from './activity';
import { getSettings } from './settings';

/** Reports that count towards the fee: not dismissed, and made after the last fee was paid. */
export function openReportsWhere(store: { id: string; reportsClearedAt: Date | null }) {
  return { storeId: store.id, dismissed: false, ...(store.reportsClearedAt ? { createdAt: { gt: store.reportsClearedAt } } : {}) };
}

/** When a store reaches the report limit, pause it until the seller pays the report fee. */
export async function refreshReportBlock(storeId: string) {
  const [store, s] = await Promise.all([prisma.store.findUnique({ where: { id: storeId } }), getSettings()]);
  if (!store || store.reportBlocked || s.reportLimit <= 0) return;
  const count = await prisma.report.count({ where: openReportsWhere(store) });
  if (count < s.reportLimit) return;
  await prisma.store.update({ where: { id: storeId }, data: { reportBlocked: true, reportFeeDue: s.reportFee * 100 } });
  await logActivity({
    storeId,
    actor: 'system',
    action: 'reports.blocked',
    detail: `${store.name} reached ${count} customer reports and was paused until it pays the ₦${s.reportFee.toLocaleString()} fee.`,
  });
}

/** The fee was paid (or waived): reopen the store and start counting reports again from now. */
export async function settleReportFee(storeId: string, how: string) {
  const store = await prisma.store.update({
    where: { id: storeId },
    data: { reportBlocked: false, reportFeeDue: 0, reportsClearedAt: new Date() },
  });
  await logActivity({ storeId, actor: 'system', action: 'reports.cleared', detail: `${store.name}'s report fee was ${how}; the store reopened.` });
}
