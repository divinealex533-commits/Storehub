import { unstable_cache } from 'next/cache';
import { prisma } from './db';

export type CategoryArt = { id: string; name: string; emoji: string; iconAt: Date | null };

const load = unstable_cache(
  async () => (await prisma.category.findMany({ select: { id: true, name: true, emoji: true, iconAt: true } })).map((c) => ({ ...c, iconAt: c.iconAt?.toISOString() ?? null })),
  ['category-art'],
  { tags: ['categories'], revalidate: 300 },
);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The category picture for a product without its own photo: by its category, else by its platform
 * name ("Facebook" → the Facebook category, "Twitter" → "Twitter / X").
 */
export async function categoryArtFor(categoryId: string | null | undefined, platform: string): Promise<CategoryArt | null> {
  let all: Awaited<ReturnType<typeof load>>;
  try {
    all = await load();
  } catch {
    return null;
  }
  const p = norm(platform);
  const hit =
    (categoryId ? all.find((c) => c.id === categoryId) : undefined) ??
    all.find((c) => norm(c.name) === p) ??
    (p.length >= 3 ? all.find((c) => norm(c.name).split(' ').includes(p.split(' ')[0]!) || p.split(' ').includes(norm(c.name).split(' ')[0]!)) : undefined);
  return hit ? { ...hit, iconAt: hit.iconAt ? new Date(hit.iconAt) : null } : null;
}
