import { after } from 'next/server';
import { supplierConfigured, syncSupplier } from './supplier';

/** After the page is sent, refresh YoungPG products if the last sync is over 15 minutes old. */
export function scheduleSupplierSync() {
  if (!supplierConfigured()) return;
  after(async () => {
    await syncSupplier().catch(() => undefined);
  });
}
