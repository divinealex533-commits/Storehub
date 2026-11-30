import type { ProblemStatus } from '@prisma/client';
import { escalateOrderProblem, reportOrderProblem, resellerEscalateProblem, resellerReportProblem, resellerSolveProblem, solveOrderProblem } from '@/app/actions/problems';
import { formatDate, naira } from '@/lib/format';
import { PROBLEM_LABEL, PROBLEM_REASONS } from '@/lib/problems';
import ActionForm from './ActionForm';
import CopyButton from './CopyButton';
import StoreFields from './StoreFields';
import SecretField from './ui/SecretField';

export type PanelProblem = {
  id: string;
  status: ProblemStatus;
  reason: string;
  sellerNote: string;
  adminNote: string;
  dueAt: Date;
  refundAmount: number;
  replacement: { login: string; password: string; notes?: string } | null;
};

/** "5h 20m" until a time */
export function hoursLeft(d: Date) {
  const ms = d.getTime() - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Under each order: report a bad log, follow the report, and see the replacement.
 * mode "store": a store customer (needs storeId/base). mode "reseller": a marketplace API reseller.
 */
export default function ProblemPanel({
  mode,
  orderId,
  storeId = '',
  base = '',
  reportUntil,
  problem,
}: {
  mode: 'store' | 'reseller';
  orderId: string;
  storeId?: string;
  base?: string;
  reportUntil: Date;
  problem: PanelProblem | null;
}) {
  const hidden = mode === 'store' ? <StoreFields storeId={storeId} base={base} /> : null;
  const report = mode === 'store' ? reportOrderProblem : resellerReportProblem;
  const escalate = mode === 'store' ? escalateOrderProblem : resellerEscalateProblem;
  const solve = mode === 'store' ? solveOrderProblem : resellerSolveProblem;

  if (!problem) {
    const left = hoursLeft(reportUntil);
    if (!left) return null;
    return (
      <details className="group rounded-xl border border-line bg-ink/60">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-soft hover:text-white">
          <span>⚠️ Log not working? Report it</span>
          <span className="font-normal text-muted">{left} left</span>
        </summary>
        <ActionForm action={report} submit="Send to seller" pendingText="Sending…" className="space-y-3 border-t border-line p-3" buttonClass="btn btn-danger btn-sm w-full">
          {hidden}
          <input type="hidden" name="orderId" value={orderId} />
          <select name="reason" required aria-label="What’s wrong?" className="input">
            {PROBLEM_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <textarea name="details" rows={2} maxLength={1000} placeholder="What happened when you tried to log in?" className="input" />
          <p className="text-xs text-muted">The seller will replace it or refund your wallet. If they don’t, the site admin decides.</p>
        </ActionForm>
      </details>
    );
  }

  const [label, cls] = PROBLEM_LABEL[problem.status];
  const due = hoursLeft(problem.dueAt);
  const canEscalate = problem.status === 'DECLINED' || (problem.status === 'OPEN' && !due);
  const open = problem.status === 'OPEN' || problem.status === 'DECLINED';
  const fields = (
    <>
      {hidden}
      <input type="hidden" name="problemId" value={problem.id} />
    </>
  );
  return (
    <div className="space-y-2 rounded-xl border border-line bg-ink/60 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted">You reported: {problem.reason}</span>
        <span className={`badge ${cls}`}>{label}</span>
      </div>
      {problem.status === 'OPEN' && <p className="text-soft">{due ? `The seller has ${due} to replace it or refund you.` : 'The seller didn’t answer in time. You can ask the site admin to decide.'}</p>}
      {problem.status === 'DECLINED' && (
        <p className="text-soft">The seller says: <span className="text-white">“{problem.sellerNote}”</span>. Still not working? Ask the admin to decide.</p>
      )}
      {problem.status === 'ESCALATED' && <p className="text-soft">The site admin is looking at this and will replace, refund or close it.</p>}
      {problem.status === 'REFUNDED' && <p className="text-success">{naira(problem.refundAmount)} was refunded to your {mode === 'store' ? 'wallet in this store' : 'API wallet'}.</p>}
      {problem.status === 'CLOSED' && <p className="text-soft">Closed.{problem.adminNote ? <> Admin: <span className="text-white">“{problem.adminNote}”</span></> : ''}</p>}
      {problem.status === 'REPLACED' && problem.replacement && (
        <div className="space-y-2">
          <p className="text-success">Here’s your replacement log:</p>
          <div className="flex items-center gap-2 rounded-lg bg-ink px-3 py-2">
            <span className="w-16 shrink-0 text-xs text-muted">Login</span>
            <span className="min-w-0 flex-1 break-all font-mono text-sm text-white">{problem.replacement.login}</span>
            <CopyButton value={problem.replacement.login} label="Login" />
          </div>
          <SecretField label="Password" value={problem.replacement.password} />
          {problem.replacement.notes && <SecretField label="Details" value={problem.replacement.notes} />}
        </div>
      )}
      {(canEscalate || open) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {canEscalate && (
            <ActionForm action={escalate} submit="Ask the admin to decide" pendingText="Sending…" className="space-y-2" buttonClass="btn btn-primary btn-sm">
              {fields}
            </ActionForm>
          )}
          {open && (
            <ActionForm action={solve} submit="It works now" pendingText="…" className="space-y-2" buttonClass="btn btn-ghost btn-sm">
              {fields}
            </ActionForm>
          )}
        </div>
      )}
      {problem.status === 'OPEN' && due && <p className="text-[11px] text-muted">Seller deadline: {formatDate(problem.dueAt)}</p>}
    </div>
  );
}
