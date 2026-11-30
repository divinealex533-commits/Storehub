import { prisma } from '@/lib/db';
import { requireSeller } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { getSettings, whatsappLink } from '@/lib/settings';
import { storeHref } from '@/lib/store';
import { requestDomain, setDomainChoice } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Domain' };
export const dynamic = 'force-dynamic';

const STATUS = {
  REQUESTED: ['Waiting for the admin', 'bg-[#3D2E0A] text-warn'],
  PURCHASED: ['Domain bought, connecting…', 'bg-[#10294A] text-[#7DB8FF]'],
  CONNECTED: ['Connected', 'bg-[#0F3B2C] text-success'],
  CANCELLED: ['Cancelled', 'bg-line text-soft'],
} as const;

export default async function DomainPage() {
  const { store } = await requireSeller();
  const [s, requests] = await Promise.all([
    getSettings(),
    prisma.domainRequest.findMany({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' } }),
  ]);
  const open = requests.find((r) => r.status === 'REQUESTED' || r.status === 'PURCHASED');
  const wa = whatsappLink(s.whatsapp, `Hello admin, I want my own domain${open ? ` (${open.domain})` : ''} for my store "${store.name}" on ${s.name}.`);
  const own = store.domainChoice === 'OWN';
  const choice = (on: boolean) => `card flex-1 cursor-pointer p-5 text-left transition ${on ? 'border-accent ring-1 ring-accent' : 'hover:border-line2'}`;

  return (
    <>
      <PageTitle title="Domain">Do you want your own domain, or keep using the site’s link?</PageTitle>

      <div className="flex flex-col gap-4 sm:flex-row">
        <form action={setDomainChoice} className="flex flex-1">
          <input type="hidden" name="choice" value="SITE" />
          <button type="submit" className={choice(!own)}>
            <div className="font-semibold text-white">Use the site’s domain</div>
            <div className="mt-1 font-mono text-sm text-muted">{storeHref(store)}</div>
            <div className="mt-2 text-sm text-soft">Free, works right away.</div>
          </button>
        </form>
        <form action={setDomainChoice} className="flex flex-1">
          <input type="hidden" name="choice" value="OWN" />
          <button type="submit" className={choice(own)}>
            <div className="font-semibold text-white">My own domain</div>
            <div className="mt-1 font-mono text-sm text-muted">{store.customDomain ?? 'yourstore.com'}</div>
            <div className="mt-2 text-sm text-soft">Text the admin; they buy the domain and connect it to your store.</div>
          </button>
        </form>
      </div>

      {store.customDomain && (
        <p className="alert-ok">
          Your store is live at <a href={`https://${store.customDomain}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{store.customDomain}</a>.
        </p>
      )}

      {own && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="card p-6">
            <h2 className="mb-1 text-lg font-semibold text-white">Request a domain</h2>
            <p className="mb-4 text-sm text-muted">Tell us the name you want. Then text the admin on WhatsApp to arrange it.</p>
            {open ? (
              <p className="alert-ok">Your request for <b>{open.domain}</b> is in progress.</p>
            ) : (
              <ActionForm action={requestDomain} submit="Send request" pendingText="Sending…" resetOnOk>
                <div>
                  <label htmlFor="domain" className="label">Domain you want</label>
                  <input id="domain" name="domain" required placeholder="mystore.com" className="input" />
                </div>
                <div>
                  <label htmlFor="note" className="label">Note for the admin (optional)</label>
                  <textarea id="note" name="note" rows={2} placeholder="Second choice, budget for the domain…" className="input" />
                </div>
              </ActionForm>
            )}
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn mt-4 w-full bg-whatsapp text-white hover:opacity-90">
                Text the admin on WhatsApp
              </a>
            )}
          </section>
          <section className="card p-6">
            <h2 className="mb-4 text-lg font-semibold text-white">Your requests</h2>
            {requests.length ? (
              <ul className="space-y-3">
                {requests.map((r) => (
                  <li key={r.id} className="rounded-xl border border-line p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-white">{r.domain}</span>
                      <span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted">Requested {formatDate(r.createdAt)}</div>
                    {r.adminNote && <div className="mt-2 text-sm text-soft">Admin: {r.adminNote}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No requests yet.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
