/** Product photo, or a coloured tile with the platform's first letter. */
export default function ListingThumb({ id, imageAt, platform, className = '' }: { id: string; imageAt: Date | null; platform: string; className?: string }) {
  if (imageAt) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/listings/${id}/image?v=${imageAt.getTime()}`} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" />;
  }
  const hue = [...platform].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <div className={`flex h-full w-full items-center justify-center font-display text-2xl font-bold text-white ${className}`} style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 45%), hsl(${(hue + 40) % 360} 70% 30%))` }}>
      {platform.slice(0, 1).toUpperCase()}
    </div>
  );
}
