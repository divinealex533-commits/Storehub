import type { ProblemStatus } from '@prisma/client';
import { adminCloseProblem, adminRefundProblem, adminReplaceProblem, sellerDeclineProblem, sellerRefundProblem, sellerReplaceProblem } from '@/app/actions/problems';
import { decryptSecret } from '@/lib/crypto';
import { formatDate, naira, timeAgo } from '@/lib/format';
import { PROBLEM_LABEL, UNRESOLVED } from '@/lib/problems';
import ActionForm from './ActionForm';
import { hoursLeft } from './ProblemPanel';
import SecretField from './ui/SecretField';

export type ReviewProblem = {
  id: string;
  status: ProblemStatus;
  reason: string;
  details: string;
  sellerNote: string;
  adminNote: string;
  dueAt: Date;
  createdAt: Date;
  resolvedBy: string;
  refundAmount: number;
  customer: { name: string; email: string; resellerId: string | null };
  store?: { name: string; slug: string };
  order: { amount: number; createdAt: Date; listing: { title: string }; credential: { login: string; secretEnc: string } };
};

function passwordOf(enc: string) {
  try {
    return decryptSecret(enc).password;
  } catch {
    return '(could not read)';
  }
}

/** One bad log report, with the seller's or the admin's buttons. */
export default function ProblemReviewCard({ p, mode, stock }: { p: ReviewProblem; mode: 'seller' | 'admin'; stock: number }) {
  const [label, cls] = PROBLEM_LABEL[p.status];
  const unresolved = UNRESOLVED.includes(p.status);
  const due = hoursLeft(p.dueAt);
  const hidden = <input type="hidden" name="problemId" value={p.id} />;
  const buyer = p.customer.resellerId ? `${p.customer.name}` : `${p.customer.name} · ${p.customer.email}`;
  return (
    <article className={`card space-y-4 p-5 ${p.status === 'ESCALATED' ? 'border-[#7DB8FF]/40' : p.status === 'OPEN' && !due ? 'border-danger/50' : ''}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-white">{p.order.listing.title}</h3>
          <p className="text-xs text-muted">
            {mode === 'admin' && p.store ? <>{p.store.name} · </> : null}
            Bought by {buyer} · {formatDate(p.order.createdAt)} · {naira(p.order.amount)}
          </p>
        </div>
        <span className={`badge ${cls}`}>{label}</span>
      </header>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg bg-ink px-3 py-2 text-sm">
          <div className="text-xs text-muted">Login sold</div>
          <div className="break-all font-mono text-white">{p.order.credential.login}</div>
        </div>
        <SecretField label="Password" value={passwordOf(p.order.credential.secretEnc)} />
      </div>

      <div className="rounded-xl bg-white/[0.04] p-3 text-sm">
        <div className="font-semibold text-white">“{p.reason}”</div>
        {p.details && <p className="mt-1 whitespace-pre-wrap text-soft">{p.details}</p>}
        <p className="mt-2 text-xs text-muted">Reported {timeAgo(p.createdAt)}</p>
      </div>
      {p.sellerNote && <p className="text-sm text-soft">Seller replied: <span className="text-white">“{p.sellerNote}”</span></p>}
      {p.adminNote && <p className="text-sm text-soft">Admin note: <span className="text-white">“{p.adminNote}”</span></p>}

      {unresolved && p.status === 'OPEN' && (
        <p className={`text-sm ${due ? 'text-warn' : 'text-danger'}`}>
          {due ? `${due} left to answer. After that the buyer can ask the admin.` : 'Time is up. The buyer can now ask the admin to decide.'}
        </p>
      )}

      {unresolved ? (
        <div className="flex flex-wrap items-start gap-2 border-t border-line pt-4">
          <ActionForm action={mode === 'seller' ? sellerReplaceProblem : adminReplaceProblem} submit={`Replace (${stock} in stock)`} pendingText="Replacing…" className="space-y-2" buttonClass="btn btn-primary btn-sm">
            {hidden}
          </ActionForm>
          <ActionForm action={mode === 'seller' ? sellerRefundProblem : adminRefundProblem} submit={`Refund ${naira(p.order.amount)}`} pendingText="Refunding…" className="space-y-2" buttonClass="btn btn-ghost btn-sm">
            {hidden}
          </ActionForm>
          {mode === 'seller' && p.status === 'OPEN' && (
            <details className="w-full sm:w-auto sm:flex-1">
              <summary className="btn btn-ghost btn-sm cursor-pointer list-none">The log works…</summary>
              <ActionForm action={sellerDeclineProblem} submit="Send to buyer" pendingText="Sending…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm">
                {hidden}
                <textarea name="note" rows={2} required minLength={5} maxLength={500} placeholder="Explain how to log in, e.g. use the 2FA code in Details." className="input" />
              </ActionForm>
            </details>
          )}
          {mode === 'admin' && (
            <details className="w-full sm:w-auto sm:flex-1">
              <summary className="btn btn-ghost btn-sm cursor-pointer list-none">Seller is right…</summary>
              <ActionForm action={adminCloseProblem} submit="Close report" pendingText="Closing…" className="mt-2 space-y-2" buttonClass="btn btn-danger btn-sm">
                {hidden}
                <textarea name="note" rows={2} maxLength={500} placeholder="Note to the buyer (optional)" className="input" />
              </ActionForm>
            </details>
          )}
        </div>
      ) : (
        <p className="border-t border-line pt-3 text-xs text-muted">
          {p.status === 'REFUNDED' ? `Refunded ${naira(p.refundAmount)}` : label} by {p.resolvedBy || 'buyer'}.
        </p>
      )}
    </article>
  );
}
