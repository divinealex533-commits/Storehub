import type { FormState } from '@/app/actions/types';
import ActionForm from './ActionForm';
import Countdown from './Countdown';
import SubmitButton from './SubmitButton';

const PERCENTS = [5, 10, 15, 20, 25, 30, 40, 50];
const HOURS = [[1, '1 hour'], [3, '3 hours'], [6, '6 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days']] as const;

/** Start / end a flash deal on one product (seller dashboard and admin). */
export default function DealControls({
  id,
  percent,
  endsAt,
  start,
  end,
}: {
  id: string;
  percent: number;
  endsAt: Date | null;
  start: (prev: FormState, fd: FormData) => Promise<FormState>;
  end: (fd: FormData) => Promise<void>;
}) {
  const running = percent > 0 && endsAt && endsAt > new Date();
  if (running) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F97316]/40 bg-[#3B1405]/40 px-3 py-2 text-sm">
        <span className="font-semibold text-[#FB923C]">🔥 {percent}% off</span>
        <Countdown to={endsAt!} prefix="· ends in" className="text-soft" />
        <form action={end} className="ml-auto">
          <input type="hidden" name="id" value={id} />
          <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">End deal</SubmitButton>
        </form>
      </div>
    );
  }
  return (
    <details>
      <summary className="btn btn-ghost btn-sm cursor-pointer list-none">🔥 Flash deal</summary>
      <ActionForm action={start} submit="Start deal" pendingText="Starting…" className="mt-2 flex flex-wrap items-end gap-2" buttonClass="btn btn-primary btn-sm">
        <input type="hidden" name="id" value={id} />
        <label className="text-xs text-muted">
          Discount
          <select name="percent" defaultValue={20} className="input mt-1 w-28 py-2 text-sm">
            {PERCENTS.map((p) => <option key={p} value={p}>{p}% off</option>)}
          </select>
        </label>
        <label className="text-xs text-muted">
          For
          <select name="hours" defaultValue={6} className="input mt-1 w-32 py-2 text-sm">
            {HOURS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
          </select>
        </label>
      </ActionForm>
    </details>
  );
}
