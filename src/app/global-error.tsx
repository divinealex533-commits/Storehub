'use client';

import './globals.css';
import ErrorScreen from '@/components/ErrorScreen';

/** Last-resort error page (when even the main layout fails), with its own <html>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <ErrorScreen error={error} reset={reset} />
      </body>
    </html>
  );
}
