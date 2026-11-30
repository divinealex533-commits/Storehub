import { notFound } from 'next/navigation';
import { features } from './plans';
import { storeBase, storeFromParam } from './store';

/** Loads the store for a /s/[slug] page: its link prefix and what its plan allows. */
export async function loadStore(params: Promise<{ slug: string }>) {
  const { slug } = await params;
  const store = await storeFromParam(slug);
  if (!store) notFound();
  const base = await storeBase(store);
  return { store, base, f: features(store) };
}
