import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireReseller } from '@/lib/auth';
import { decryptSecret } from '@/lib/crypto';
import { formatDate, naira } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import ProblemPanel from '@/components/ProblemPanel';
import CopyButton from '@/components/CopyButton';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'My purchases' };
export const dynamic = 'force-dynamic';

const PAGE = 50;

export default async function ResellerOrders({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const user = await requireReseller();
  const where = { source: 'api', customer: { resellerId: user.id } };
  const [orders, total, settings] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: {
        listing: { select: { title: true } },
        store: { select: { name: true } },
        credential: { select: { login: true, secretEnc: true } },
        problem: { include: { replacement: { select: { login: true, secretEnc: true } } } },
      },
    }),
    prisma.order.count({ where }),
    getSettings(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const secretOf = (enc: string) => {
    try {
      return decryptSecret(enc);
    } catch {
      return { password: '(could not read)', notes: '' };
    }
  };
  return (
    <>
      <PageTitle title="My purchases">Everything you’ve bought through the API ({total.toLocaleString()}).</PageTitle>
      <section className="card p-6">
        {orders.length ? (
          <div className="table-wrap">
            <table className="data-table min-w-[1080px]">
              <thead><tr><th>Date</th><th>Product</th><th>Store</th><th>Login</th><th>Password</th><th>Price</th><th className="w-[280px]">Problem?</th></tr></thead>
              <tbody>
                {orders.map((o) => {
                  const s = secretOf(o.credential.secretEnc);
                  return (
                    <tr key={o.id}>
                      <td className="whitespace-nowrap text-muted">{formatDate(o.createdAt)}</td>
                      <td><Link href={`/reseller/orders/${o.id}`} className="font-medium text-white hover:underline">{o.listing.title}</Link><div className="font-mono text-xs text-accent-text">Open order →</div></td>
                      <td className="text-soft">{o.store.name}</td>
                      <td className="break-all font-mono text-soft">{o.credential.login}</td>
                      <td><span className="flex items-center gap-1 font-mono text-soft">{s.password}<CopyButton value={s.password} label="Password" /></span>{s.notes && <div className="text-xs text-muted">{s.notes}</div>}</td>
                      <td>{naira(o.amount)}</td>
                      <td className="align-top">
                        <ProblemPanel
                          mode="reseller"
                          orderId={o.id}
                          reportUntil={new Date(o.createdAt.getTime() + settings.problemWindowHours * 3_600_000)}
                          problem={o.problem ? { ...o.problem, replacement: o.problem.replacement ? { login: o.problem.replacement.login, ...secretOf(o.problem.replacement.secretEnc) } : null } : null}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-muted">No purchases yet.</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={`?page=${page - 1}`} className="btn btn-ghost btn-sm">← Newer</Link> : <span />}
            <span className="text-muted">Page {page} of {pages}</span>
            {page < pages ? <Link href={`?page=${page + 1}`} className="btn btn-ghost btn-sm">Older →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
