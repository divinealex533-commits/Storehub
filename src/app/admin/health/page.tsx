import Link from 'next/link';
import { headers } from 'next/headers';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { timeAgo } from '@/lib/format';
import { runHealthChecks, type Check, type CheckStatus } from '@/lib/health';
import { originFrom } from '@/lib/payments';
import { clearSiteErrors, sendReportNow } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Site checker' };
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const ICON: Record<CheckStatus, string> = { ok: '✅', warn: '⚠️', fail: '❌' };
const TONE: Record<CheckStatus, string> = { ok: 'text-success', warn: 'text-warn', fail: 'text-danger' };

export default async function HealthPage() {
  await requireAdmin();
  const origin = (process.env.SITE_URL ?? originFrom(await headers())).replace(/\/$/, '');
  const started = Date.now();
  const [checks, errors] = await Promise.all([
    runHealthChecks(origin),
    prisma.activity.findMany({ where: { action: 'site.error' }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, detail: true, createdAt: true } }),
  ]);
  const took = ((Date.now() - started) / 1000).toFixed(1);
  const fails = checks.filter((c) => c.status === 'fail').length;
  const warns = checks.filter((c) => c.status === 'warn').length;
  const score = Math.round((checks.filter((c) => c.status === 'ok').length / checks.length) * 100);
  const groups = [...new Set(checks.map((c) => c.group))];
  const overall: CheckStatus = fails ? 'fail' : warns ? 'warn' : 'ok';

  return (
    <>
      <PageTitle title="Site checker">Tests the whole site right now: database, payments, YoungPG, settings and the main pages, plus errors visitors hit.</PageTitle>

      <section className={`card flex flex-wrap items-center gap-5 p-6 ${overall === 'fail' ? 'border-danger/50' : overall === 'warn' ? 'border-warn/40' : 'border-success/40'}`}>
        <div className="relative h-24 w-24 shrink-0">
          <svg viewBox="0 0 36 36" className="h-24 w-24 -rotate-90" aria-hidden="true">
            <circle cx="18" cy="18" r="15.9" fill="none" className="stroke-line" strokeWidth="3.2" />
            <circle cx="18" cy="18" r="15.9" fill="none" strokeWidth="3.2" strokeLinecap="round" strokeDasharray={`${score} 100`} className={overall === 'fail' ? 'stroke-danger' : overall === 'warn' ? 'stroke-warn' : 'stroke-success'} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-display text-2xl font-bold text-white">{score}%</span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className={`font-display text-2xl font-bold ${TONE[overall]}`}>
            {overall === 'ok' ? 'Everything is working' : overall === 'warn' ? `${warns} thing${warns === 1 ? '' : 's'} to look at` : `${fails} problem${fails === 1 ? '' : 's'} found`}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {checks.length} checks in {took}s · {fails} failed · {warns} warnings
          </p>
        </div>
        <Link href="/admin/health" prefetch={false} className="btn btn-primary">🔄 Check again</Link>
      </section>

      <section className="card flex flex-wrap items-center gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-white">📊 Weekly report</h2>
          <p className="text-sm text-muted">Every Monday from 8am you get last week’s numbers on your phone (turn on notifications on the Overview page).</p>
        </div>
        <ActionForm action={sendReportNow} submit="Send last week’s report now" pendingText="Sending…" buttonClass="btn btn-ghost btn-sm">
          <span className="hidden" />
        </ActionForm>
      </section>

      <Help
        steps={[
          'Every time you open this page it tests the site live. Nothing is changed and no money moves.',
          '❌ means something is broken for customers; ⚠️ means it works but needs attention; ✅ is fine. Each problem says how to fix it.',
          'At the bottom are errors visitors’ phones reported. You also get a phone notification (at most once an hour) when a visitor hits an error.',
          'Something you can’t fix? Send me (Claude) a screenshot of this page.',
        ]}
      />

      {groups.map((g) => (
        <section key={g} className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{g}</h2>
          <div className="card divide-y divide-line">
            {checks.filter((c) => c.group === g).map((c: Check) => (
              <div key={c.name} className="flex items-start gap-3 p-4">
                <span className="emoji text-lg leading-6" aria-label={c.status}>{ICON[c.status]}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">{c.name}</span>
                    {c.href && <Link href={c.href} className="text-xs font-semibold text-accent-text">Open →</Link>}
                  </div>
                  <p className={`mt-0.5 break-words text-sm ${c.status === 'ok' ? 'text-soft' : TONE[c.status]}`}>{c.detail}</p>
                  {c.fix && c.status !== 'ok' && <p className="mt-1 text-xs text-muted">👉 {c.fix}</p>}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Errors visitors hit</h2>
          {errors.length > 0 && (
            <form action={clearSiteErrors}>
              <SubmitButton className="btn btn-ghost btn-sm" pendingText="Clearing…">Clear list</SubmitButton>
            </form>
          )}
        </div>
        <div className="card divide-y divide-line">
          {errors.length ? (
            errors.map((e) => (
              <div key={e.id} className="flex items-start gap-3 p-4">
                <span className="emoji" aria-hidden="true">{e.detail.includes('fixed itself') ? '🔄' : '🐞'}</span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-mono text-xs text-soft">{e.detail}</p>
                  <p className="mt-0.5 text-xs text-muted">{timeAgo(e.createdAt)}</p>
                </div>
              </div>
            ))
          ) : (
            <p className="p-6 text-center text-sm text-muted">No errors reported. 🎉</p>
          )}
        </div>
        <p className="text-xs text-muted">🔄 = the page reloaded itself after a site update (harmless). 🐞 = a real error: send me a screenshot of this list.</p>
      </section>
    </>
  );
}
