import Link from 'next/link';
import type { ReactNode } from 'react';

export const LEGAL_UPDATED = '30 November 2026';

/** Shared layout for Terms, Privacy and Refunds: a contents list and numbered sections. */
export default function LegalPage({ title, intro, sections }: { title: string; intro: ReactNode; sections: { id: string; title: string; body: ReactNode }[] }) {
  return (
    <div className="container-x py-12">
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow">Legal</p>
        <h1 className="mt-2 font-display text-4xl font-bold text-white">{title}</h1>
        <p className="mt-2 text-sm text-muted">Last updated {LEGAL_UPDATED}</p>
        <div className="mt-6 text-soft">{intro}</div>
        <nav aria-label="On this page" className="card mt-8 p-5">
          <p className="mb-2 text-sm font-semibold text-white">On this page</p>
          <ol className="grid gap-1 text-sm sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}><a href={`#${s.id}`} className="text-soft hover:text-white">{i + 1}. {s.title}</a></li>
            ))}
          </ol>
        </nav>
        <div className="mt-10 space-y-10">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="font-display text-xl font-bold text-white">{i + 1}. {s.title}</h2>
              <div className="legal mt-3 space-y-3 text-[15px] leading-relaxed text-soft">{s.body}</div>
            </section>
          ))}
        </div>
        <p className="mt-12 border-t border-line pt-6 text-sm text-muted">
          See also: <Link href="/terms" className="text-accent-text">Terms of Service</Link> · <Link href="/privacy" className="text-accent-text">Privacy Policy</Link> · <Link href="/refunds" className="text-accent-text">Refund Policy</Link>
        </p>
      </div>
    </div>
  );
}

/** How to reach the site: support email and/or WhatsApp from Admin → Settings. */
export function ContactLine({ email, whatsapp }: { email: string; whatsapp: string | null }) {
  if (!email && !whatsapp) return <>through the contact details in the footer of this website</>;
  return (
    <>
      {email && <>by email at <a href={`mailto:${email}`} className="text-accent-text">{email}</a></>}
      {email && whatsapp && ' or '}
      {whatsapp && <>on <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="text-accent-text">WhatsApp</a></>}
    </>
  );
}
