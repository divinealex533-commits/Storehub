import { ImageResponse } from 'next/og';
import { type NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { features } from '@/lib/plans';
import { stockOf } from '@/lib/stock';

export const dynamic = 'force-dynamic';

const SITE = (process.env.SITE_URL ?? 'https://resellersmarketplace.store').replace(/\/$/, '');

/** Google font (TTF) with only the letters we draw, so it's small and quick. */
async function font(family: string, weight: number, text: string) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}&text=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(4000) })).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    return await (await fetch(url, { signal: AbortSignal.timeout(4000) })).arrayBuffer();
  } catch {
    return null;
  }
}

/** A 1080×1920 picture of one product (for WhatsApp Status, Instagram stories…). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await prisma.listing.findFirst({
    where: { id, active: true, hiddenByAdmin: false },
    include: {
      image: { select: { data: true, type: true } },
      store: { select: { name: true, slug: true, plan: true, activeUntil: true, suspended: true, reportBlocked: true, accentColor: true, customDomain: true } },
      _count: { select: { credentials: { where: { status: 'AVAILABLE' } } } },
    },
  });
  if (!l || !features(l.store).live) return new Response('Not found', { status: 404 });

  const accent = l.store.plan === 'PRO' && /^#[0-9a-f]{6}$/i.test(l.store.accentColor) ? l.store.accentColor : '#7C3AED';
  const price = `₦${(l.price / 100).toLocaleString('en-NG')}`;
  const link = l.store.customDomain ? l.store.customDomain : `${SITE.replace(/^https?:\/\//, '')}/s/${l.store.slug}`;
  const stock = stockOf(l);
  // Satori draws PNG/JPEG only (not WebP)
  const photo = l.image && /png|jpe?g/i.test(l.image.type) ? `data:${l.image.type};base64,${Buffer.from(l.image.data).toString('base64')}` : null;
  const title = l.title.length > 90 ? `${l.title.slice(0, 88)}…` : l.title;

  const allText = `${l.store.name}${title}${price}${link}${l.platform} Verified seller on Resellers Marketplace In stock Instant delivery Sold out Buy now Pay with card, transfer or wallet. Login delivered the second you pay.0123456789`;
  const [bold, regular] = await Promise.all([font('Space Grotesk', 700, allText), font('Inter', 500, allText)]);
  // Without our font the ₦ sign may not draw, so fall back to "NGN"
  const shownPrice = bold ? price : `NGN ${(l.price / 100).toLocaleString('en-NG')}`;
  const fonts = [
    ...(bold ? [{ name: 'Display', data: bold, weight: 700 as const, style: 'normal' as const }] : []),
    ...(regular ? [{ name: 'Body', data: regular, weight: 500 as const, style: 'normal' as const }] : []),
  ];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#0B1020', color: '#fff', fontFamily: 'Body', position: 'relative', padding: 72 }}>
        <div style={{ position: 'absolute', top: -300, right: -300, width: 1000, height: 1000, display: 'flex', backgroundImage: `radial-gradient(circle, ${accent}99 0%, ${accent}00 65%)` }} />
        <div style={{ position: 'absolute', bottom: -300, left: -300, width: 900, height: 900, display: 'flex', backgroundImage: 'radial-gradient(circle, #22C55E55 0%, #22C55E00 65%)' }} />

        {/* Store */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 28, background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Display', fontSize: 52, fontWeight: 700 }}>
            {l.store.name.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontFamily: 'Display', fontSize: 48, fontWeight: 700 }}>{l.store.name}</div>
            <div style={{ fontSize: 28, color: '#9AA3C0' }}>Verified seller on Resellers Marketplace</div>
          </div>
        </div>

        {/* Product */}
        <div style={{ marginTop: 64, display: 'flex', flexDirection: 'column', borderRadius: 48, background: 'rgba(255,255,255,0.06)', border: '2px solid rgba(255,255,255,0.12)', overflow: 'hidden' }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" width={936} height={585} style={{ width: 936, height: 585, objectFit: 'cover' }} />
          ) : (
            <div style={{ width: 936, height: 585, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `linear-gradient(135deg, ${accent}, #1B1747)`, fontFamily: 'Display', fontSize: 120, fontWeight: 700 }}>
              {l.platform}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', padding: 56 }}>
            <div style={{ fontSize: 30, letterSpacing: 4, color: '#9AA3C0' }}>{l.platform.toUpperCase()}</div>
            <div style={{ marginTop: 16, fontFamily: 'Display', fontSize: 64, fontWeight: 700, lineHeight: 1.15 }}>{title}</div>
            <div style={{ marginTop: 36, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontFamily: 'Display', fontSize: 120, fontWeight: 700, color: '#fff' }}>{shownPrice}</div>
              <div style={{ display: 'flex', padding: '18px 30px', borderRadius: 9999, fontSize: 32, background: stock > 0 ? 'rgba(34,197,94,0.18)' : 'rgba(239,68,68,0.18)', color: stock > 0 ? '#4ADE80' : '#F87171' }}>
                {stock > 0 ? 'In stock' : 'Sold out'}
              </div>
            </div>
            <div style={{ marginTop: 20, fontSize: 32, color: '#C7CCE0' }}>Instant delivery · Pay with card, transfer or wallet. Login delivered the second you pay.</div>
          </div>
        </div>

        {/* Call to action */}
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
          <div style={{ display: 'flex', padding: '30px 72px', borderRadius: 36, background: accent, fontFamily: 'Display', fontSize: 56, fontWeight: 700 }}>Buy now</div>
          <div style={{ fontSize: 40, color: '#fff' }}>{link}</div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
      fonts: fonts.length ? fonts : undefined,
      headers: { 'Cache-Control': 'public, max-age=600, s-maxage=600' },
    },
  );
}
