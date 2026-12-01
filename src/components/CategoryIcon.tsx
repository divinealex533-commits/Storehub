/** A category's uploaded icon, or its emoji when there's no icon. */
export default function CategoryIcon({ id, iconAt, emoji, size = 20, className = '' }: { id: string; iconAt: Date | null; emoji: string; size?: number; className?: string }) {
  if (iconAt) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/api/categories/${id}/icon?v=${iconAt.getTime()}`} alt="" width={size} height={size} loading="lazy" className={`inline-block shrink-0 rounded object-contain ${className}`} style={{ width: size, height: size }} />
    );
  }
  if (!emoji) return null;
  return <span className={`emoji ${className}`} aria-hidden="true">{emoji}</span>;
}
