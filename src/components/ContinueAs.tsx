import { User } from 'lucide-react';

/** One-tap "Continue as …" for a buyer already logged in on the main site (POST, see /s/[slug]/continue). */
export default function ContinueAs({ slug, name, next, variant = 'button' }: { slug: string; name: string; next?: string; variant?: 'button' | 'card' }) {
  const first = name.split(' ')[0];
  const form = (
    <form action={`/s/${slug}/continue`} method="post">
      {next && <input type="hidden" name="next" value={next} />}
      <button className={variant === 'card' ? 'btn btn-primary w-full' : 'bg-store btn btn-primary btn-sm gap-1.5'}>
        <User className="h-4 w-4" aria-hidden="true" /> Continue as {first}
      </button>
    </form>
  );
  if (variant === 'button') return form;
  return (
    <div className="space-y-3 rounded-2xl border border-accent/40 bg-accent/10 p-4">
      <p className="text-sm text-soft">
        You’re logged in on the marketplace as <b className="text-white">{name}</b>. Continue with the same account and wallet, no new sign-up.
      </p>
      {form}
    </div>
  );
}
