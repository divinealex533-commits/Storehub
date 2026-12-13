'use client';

import { useEffect, useState } from 'react';

const KEY = 'sh_auto_reload_at';

/** True for "the site was updated while this page was open" errors (old files are gone). */
function isUpdateError(error: Error) {
  const text = `${error?.name ?? ''} ${error?.message ?? ''}`;
  return /ChunkLoadError|Loading chunk|Loading CSS chunk|dynamically imported module|Failed to fetch|Failed to find Server Action|NEXT_NOT_FOUND_CHUNK|is not a valid JavaScript MIME type|Importing a module script failed/i.test(text);
}

/**
 * Friendly error page. After a site update, an open page asks for old files that no longer exist:
 * then it simply reloads itself once, so people get the new version without seeing an error.
 */
export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    // Tell the admin's Site checker (no personal data: just the page and the error)
    try {
      void fetch('/api/site-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `${error?.name ?? 'Error'}: ${error?.message ?? ''}`, digest: error?.digest, path: window.location.pathname, auto: isUpdateError(error) }),
        keepalive: true,
      }).catch(() => {});
    } catch {}
    if (!isUpdateError(error)) return;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(KEY) ?? 0);
    } catch {}
    // At most once a minute, so a real outage can't cause a reload loop
    if (Date.now() - last > 60_000) {
      try {
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch {}
      setReloading(true);
      window.location.reload();
    }
  }, [error]);

  const reload = () => {
    setReloading(true);
    window.location.reload();
  };

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <div className="emoji text-5xl" aria-hidden="true">{reloading ? '🔄' : '😕'}</div>
      <h1 className="font-display text-2xl font-bold text-white">{reloading ? 'Updating…' : 'Something went wrong'}</h1>
      <p className="max-w-sm text-soft">
        {reloading ? 'We just updated the site. Loading the new version for you.' : 'This page didn’t load properly. Reloading usually fixes it.'}
      </p>
      {!reloading && (
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reload} className="btn btn-primary">Reload page</button>
          {reset && (
            <button type="button" onClick={() => reset()} className="btn btn-ghost">Try again</button>
          )}
          <a href="/" className="btn btn-ghost">Go home</a>
        </div>
      )}
      {error?.digest && !reloading && <p className="text-xs text-muted">Error code: {error.digest}</p>}
    </main>
  );
}
