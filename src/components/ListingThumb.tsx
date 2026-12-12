import { categoryArtFor } from '@/lib/categoryArt';

/** Brand colours for the tile behind a product without its own photo. */
const BRAND: [RegExp, string][] = [
  [/facebook|\bfb\b|meta/i, 'linear-gradient(135deg, #1877F2, #0B3D91)'],
  [/instagram|\big\b/i, 'linear-gradient(135deg, #F58529, #DD2A7B 50%, #8134AF)'],
  [/tiktok/i, 'linear-gradient(135deg, #111111, #25F4EE33 60%, #FE2C5566)'],
  [/twitter|\bx\b/i, 'linear-gradient(135deg, #14171A, #3A3F45)'],
  [/youtube/i, 'linear-gradient(135deg, #FF0000, #8B0000)'],
  [/linkedin/i, 'linear-gradient(135deg, #0A66C2, #053A70)'],
  [/reddit/i, 'linear-gradient(135deg, #FF4500, #9E2A00)'],
  [/snapchat/i, 'linear-gradient(135deg, #FFFC00, #E0B800)'],
  [/telegram/i, 'linear-gradient(135deg, #26A5E4, #0B6A9C)'],
  [/whatsapp/i, 'linear-gradient(135deg, #25D366, #0E7A3A)'],
  [/discord/i, 'linear-gradient(135deg, #5865F2, #2F3699)'],
  [/gmail|google|outlook|hotmail|yahoo|proton|mail|email/i, 'linear-gradient(135deg, #EA4335, #8E1E15)'],
  [/vpn|proxy|proxies|cloud|vps|rdp/i, 'linear-gradient(135deg, #0EA5E9, #0F3B5C)'],
  [/netflix|spotify|streaming|chatgpt|\bai\b|music|movie/i, 'linear-gradient(135deg, #E50914, #3A0A0E)'],
  [/gift|card|amazon|steam|itunes/i, 'linear-gradient(135deg, #F59E0B, #92400E)'],
  [/twitch/i, 'linear-gradient(135deg, #9146FF, #4B1FA6)'],
  [/pinterest/i, 'linear-gradient(135deg, #E60023, #7A0013)'],
];

function brandBackground(platform: string) {
  for (const [re, bg] of BRAND) if (re.test(platform)) return bg;
  const hue = [...platform].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `linear-gradient(135deg, hsl(${hue} 65% 45%), hsl(${(hue + 40) % 360} 65% 28%))`;
}

/**
 * Product photo. Without one: the category's picture (uploaded in Admin → Categories) on the
 * platform's colours, else the category emoji, else the first letter.
 */
export default async function ListingThumb({ id, imageAt, platform, categoryId, className = '' }: { id: string; imageAt: Date | null; platform: string; categoryId?: string | null; className?: string }) {
  if (imageAt) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/listings/${id}/image?v=${imageAt.getTime()}`} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" />;
  }
  const art = await categoryArtFor(categoryId, platform);
  return (
    <div className={`relative flex h-full w-full items-center justify-center overflow-hidden font-display font-bold text-white ${className}`} style={{ background: brandBackground(`${platform} ${art?.name ?? ''}`), containerType: 'size' }}>
      <div aria-hidden="true" className="absolute -right-6 -top-6 h-2/3 w-2/3 rounded-full bg-white/10 blur-2xl" />
      {art?.iconAt ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/categories/${art.id}/icon?v=${art.iconAt.getTime()}`} alt="" loading="lazy" className="relative h-[46%] max-h-24 w-auto max-w-[60%] object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]" />
      ) : art?.emoji ? (
        <span className="emoji relative leading-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]" style={{ fontSize: 'min(42cqmin, 72px)' }} aria-hidden="true">{art.emoji}</span>
      ) : (
        <span className="relative" style={{ fontSize: 'min(40cqmin, 64px)' }}>{platform.slice(0, 1).toUpperCase()}</span>
      )}
    </div>
  );
}
