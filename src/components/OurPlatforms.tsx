import { ArrowUpRight } from 'lucide-react';

const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** "Explore our other platforms": links to the owner's numbers and boosting websites. */
export default function OurPlatforms({ numbersUrl, boostingUrl, compact = false }: { numbersUrl: string; boostingUrl: string; compact?: boolean }) {
  const sites = [
    numbersUrl && {
      url: numbersUrl,
      name: 'Virtual numbers',
      text: 'Rent real phone numbers worldwide to receive SMS and verification codes for any app.',
      icon: '📱',
      color: 'from-[#22C55E] to-[#15803D]',
      tags: ['WhatsApp', 'Telegram', 'Google', 'TikTok'],
    },
    boostingUrl && {
      url: boostingUrl,
      name: 'Social media boosting',
      text: 'Followers, likes, views and comments for Instagram, TikTok, YouTube and more. Fast and cheap.',
      icon: '🚀',
      color: 'from-[#F97316] to-[#DB2777]',
      tags: ['Followers', 'Likes', 'Views', 'Comments'],
    },
  ].filter(Boolean) as { url: string; name: string; text: string; icon: string; color: string; tags: string[] }[];
  if (!sites.length) return null;
  return (
    <section className={compact ? '' : 'container-x py-12'} aria-labelledby="our-platforms">
      <div className="card relative overflow-hidden p-6 sm:p-8">
        <div aria-hidden="true" className="store-glow absolute inset-0 opacity-40" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-muted">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" /> Our network
          </p>
          <h2 id="our-platforms" className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">Explore our other platforms</h2>
          <p className="mt-1 text-soft">One team, more services. Opens in a new tab.</p>
          <div className={`mt-6 grid gap-4 ${sites.length > 1 ? 'md:grid-cols-2' : ''}`}>
            {sites.map((s) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start gap-4 rounded-2xl border border-line2 bg-panel2/70 p-5 transition hover:-translate-y-0.5 hover:border-accent/60"
              >
                <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${s.color} text-3xl shadow-lg`} aria-hidden="true">
                  <span className="emoji">{s.icon}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-white">{s.name}</span>
                    <span className="truncate font-mono text-xs text-muted">{host(s.url)}</span>
                  </span>
                  <span className="mt-1 block text-sm text-soft">{s.text}</span>
                  <span className="mt-3 flex flex-wrap gap-1.5">
                    {s.tags.map((t) => (
                      <span key={t} className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-muted">{t}</span>
                    ))}
                  </span>
                </span>
                <ArrowUpRight className="h-5 w-5 shrink-0 text-muted transition group-hover:text-white" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
