import { after } from 'next/server';
import { supplierConfigured, syncSupplier } from './supplier';
import { scheduleWeeklyReport } from './weeklyReport';
import { scheduleLevels } from './sellerLevel';

/** After the page is sent, refresh YoungPG products if the last sync is over 15 minutes old. */
export function scheduleSupplierSync() {
  // Same visits also send the Monday report to the admin
  scheduleWeeklyReport();
  scheduleLevels();
  if (!supplierConfigured()) return;
  after(async () => {
    await syncSupplier().catch(() => undefined);
  });
}
