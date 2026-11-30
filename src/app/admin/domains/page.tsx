import { prisma } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { whatsappLink } from '@/lib/settings';
import { vercelConfigured } from '@/lib/vercel';
import { disconnectDomain, updateDomainRequest } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Domains' };
export const dynamic = 'force-dynamic';

const LABEL = { REQUESTED: 'New request', PURCHASED: 'Bought', CONNECTED: 'Connected', CANCELLED: 'Cancelled' } as const;

export default async function DomainsPage() {
  const [requests, connected] = await Promise.all([
    prisma.domainRequest.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
      include: { store: { select: { name: true, slug: true, owner: { select: { name: true, phone: true } } } } },
    }),
    prisma.store.findMany({ where: { customDomain: { not: null } }, select: { id: true, name: true, customDomain: true } }),
  ]);
  const auto = vercelConfigured();

  return (
    <>
      <PageTitle title="Domains">Sellers who want their own domain. Buy it, point it here, then mark it connected.</PageTitle>
      <section className="card space-y-2 p-6 text-sm text-soft">
        <h2 className="text-lg font-semibold text-white">How to connect a domain</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Buy the domain (Namecheap, Whogohost, Vercel…), then mark the request <b>Bought</b>.</li>
          <li>At the domain’s DNS settings add an <b>A record</b> for <code className="font-mono">@</code> → <code className="font-mono">76.76.21.21</code> and a <b>CNAME</b> for <code className="font-mono">www</code> → <code className="font-mono">cname.vercel-dns.com</code>.</li>
          <li>
            {auto
              ? 'Mark it Connected: the domain is added to Vercel for you automatically.'
              : 'Add the domain in Vercel → this project → Settings → Domains, then mark it Connected here.'}
          </li>
        </ol>
        <p className="text-muted">The store then opens at the root of that domain. It can take a few minutes for DNS to update.</p>
      </section>

      <section className="space-y-3">
        {requests.map((r) => {
          const wa = whatsappLink(r.store.owner.phone, `Hello ${r.store.owner.name}, about your domain ${r.domain}:`);
          return (
            <div key={r.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-lg font-semibold text-white">{r.domain}</div>
                  <div className="text-sm text-muted">{r.store.name} (/s/{r.store.slug}) · {r.store.owner.name} · {formatDate(r.createdAt)}</div>
                  {r.note && <div className="mt-1 text-sm text-soft">Seller: {r.note}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="badge bg-line text-soft">{LABEL[r.status]}</span>
                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">WhatsApp seller</a>}
                </div>
              </div>
              {r.status !== 'CONNECTED' && r.status !== 'CANCELLED' && (
                <ActionForm action={updateDomainRequest} submit="Update" className="mt-4 flex flex-wrap items-end gap-3" buttonClass="btn btn-primary btn-sm">
                  <input type="hidden" name="id" value={r.id} />
                  <div>
                    <label className="label" htmlFor={`st-${r.id}`}>Status</label>
                    <select id={`st-${r.id}`} name="status" defaultValue={r.status === 'REQUESTED' ? 'PURCHASED' : 'CONNECTED'} className="input py-2 text-sm">
                      <option value="PURCHASED">Bought</option>
                      <option value="CONNECTED">Connected</option>
                      <option value="CANCELLED">Cancel</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`dm-${r.id}`}>Final domain</label>
                    <input id={`dm-${r.id}`} name="domain" defaultValue={r.domain} className="input py-2 text-sm" />
                  </div>
                  <div className="min-w-[200px] flex-1">
                    <label className="label" htmlFor={`nt-${r.id}`}>Note to seller</label>
                    <input id={`nt-${r.id}`} name="adminNote" defaultValue={r.adminNote} className="input py-2 text-sm" />
                  </div>
                </ActionForm>
              )}
            </div>
          );
        })}
        {!requests.length && <p className="card p-10 text-center text-muted">No domain requests yet.</p>}
      </section>

      {connected.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Connected domains</h2>
          <ul className="divide-y divide-line">
            {connected.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                <span><a href={`https://${s.customDomain}`} target="_blank" rel="noopener noreferrer" className="font-mono text-white">{s.customDomain}</a> <span className="text-sm text-muted">· {s.name}</span></span>
                <form action={disconnectDomain}>
                  <input type="hidden" name="id" value={s.id} />
                  <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Disconnect</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
