import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-4xl font-bold text-white">Page not found</h1>
      <p className="text-muted">The page or store you're looking for doesn't exist.</p>
      <Link href="/" className="btn btn-primary">Go home</Link>
    </main>
  );
}
