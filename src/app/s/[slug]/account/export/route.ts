import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getCustomer } from '@/lib/customerAuth';
import { decryptSecret } from '@/lib/crypto';
import { storeFromParam } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** "Download all my logs": every login this customer bought here, as a .txt file (login:password | details). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const store = await storeFromParam((await params).slug);
  if (!store) return new NextResponse('Not found', { status: 404 });
  const customer = await getCustomer(store.id);
  if (!customer) return new NextResponse('Please log in first.', { status: 401 });
  const orders = await prisma.order.findMany({
    where: { customerId: customer.id },
    orderBy: { createdAt: 'desc' },
    take: 5000,
    include: { listing: { select: { title: true } }, credential: { select: { login: true, secretEnc: true } }, problem: { select: { replacement: { select: { login: true, secretEnc: true } } } } },
  });
  const line = (login: string, enc: string) => {
    try {
      const s = decryptSecret(enc);
      return `${login}:${s.password}${s.notes ? ` | ${s.notes.replace(/\s+/g, ' ')}` : ''}`;
    } catch {
      return `${login}:(could not read)`;
    }
  };
  const out: string[] = [`${store.name}: my logs (${orders.length})`, `Downloaded ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, ''];
  for (const o of orders) {
    out.push(`# ${o.listing.title} · ${o.createdAt.toISOString().slice(0, 10)}`);
    out.push(line(o.credential.login, o.credential.secretEnc));
    if (o.problem?.replacement) out.push(`(replacement) ${line(o.problem.replacement.login, o.problem.replacement.secretEnc)}`);
    out.push('');
  }
  return new NextResponse(out.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="my-logs-${store.slug}.txt"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
