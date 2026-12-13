import CategorySelect from './CategorySelect';
import ImageInput from '@/components/ImageInput';

type Cat = { id: string; name: string; emoji: string };

/** Fields for creating / editing a product (listing pool). */
export default function ListingFields({
  categories,
  platforms,
  idPrefix,
  value,
}: {
  categories: Cat[];
  platforms: string[];
  idPrefix: string;
  value?: { categoryId: string | null; platform: string; title: string; description: string; price: number };
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <CategorySelect id={`${idPrefix}-cat`} categories={categories} value={value?.categoryId} />
        <div>
          <label htmlFor={`${idPrefix}-platform`} className="label">Platform</label>
          <input id={`${idPrefix}-platform`} name="platform" list={`${idPrefix}-platforms`} required maxLength={40} defaultValue={value?.platform} placeholder="e.g. Instagram" className="input" />
          <datalist id={`${idPrefix}-platforms`}>
            {platforms.map((p) => <option key={p} value={p} />)}
          </datalist>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-price`} className="label">Price (₦)</label>
          <input id={`${idPrefix}-price`} name="price" type="number" min={1} step="any" required defaultValue={value?.price} placeholder="5000" className="input" />
        </div>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-title`} className="label">Product name customers see</label>
        <input id={`${idPrefix}-title`} name="title" required defaultValue={value?.title} placeholder="e.g. 5K fashion page, aged 2 years" className="input" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-desc`} className="label">Description (optional)</label>
        <textarea id={`${idPrefix}-desc`} name="description" rows={3} defaultValue={value?.description} placeholder="Followers, niche, login instructions…" className="input" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-image`} className="label">Photo (optional)</label>
        <ImageInput id={`${idPrefix}-image`} name="image" maxSide={1200} className="input py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" />
      </div>
    </>
  );
}
