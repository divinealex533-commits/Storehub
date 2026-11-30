/** The Resellers Marketplace logo (white-text version for the dark theme). */
export default function Logo({ name, tagline = false, className }: { name: string; tagline?: boolean; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={tagline ? '/brand/logo-tagline.png' : '/brand/logo.png'}
      alt={name}
      width={tagline ? 729 : 430}
      height={tagline ? 240 : 120}
      className={className ?? (tagline ? 'h-20 w-auto' : 'h-9 w-auto sm:h-10')}
      decoding="async"
    />
  );
}
