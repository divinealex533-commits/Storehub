import { prisma } from '@/lib/db';
import { addCategory, deleteCategory, removeCategoryIcon, setCategoryIcon } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import CategoryIcon from '@/components/CategoryIcon';
import Help from '@/components/Help';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Categories' };
export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const cats = await prisma.category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }], include: { _count: { select: { listings: true } } } });
  return (
    <>
      <PageTitle title="Categories">Sellers pick one of these for each product; customers browse by them on the home page, the marketplace and in stores.</PageTitle>
      <Help
        steps={[
          'Each category can have an icon image (PNG, JPG or WebP, square, up to 500 KB). It shows on the home page strip, the marketplace and store filters.',
          'No icon? The emoji is shown instead.',
          'Only upload logos you are allowed to use. Many brands publish official icons in their brand or press resources.',
        ]}
      />
      <section className="card p-6">
        <ActionForm action={addCategory} submit="Add category" resetOnOk className="flex flex-wrap items-end gap-3" buttonClass="btn btn-primary">
          <div><label htmlFor="emoji" className="label">Emoji</label><input id="emoji" name="emoji" maxLength={4} placeholder="📸" className="input w-20" /></div>
          <div className="min-w-[200px] flex-1"><label htmlFor="name" className="label">Name</label><input id="name" name="name" required placeholder="Instagram" className="input" /></div>
          <div><label htmlFor="order" className="label">Order</label><input id="order" name="order" type="number" defaultValue={cats.length} className="input w-24" /></div>
          <div><label htmlFor="icon" className="label">Icon (optional)</label><input id="icon" name="icon" type="file" accept="image/png,image/jpeg,image/webp" className="input max-w-[240px] py-2 text-sm" /></div>
        </ActionForm>
      </section>
      <section className="card p-6">
        <ul className="divide-y divide-line">
          {cats.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-2xl">
                <CategoryIcon id={c.id} iconAt={c.iconAt} emoji={c.emoji || '•'} size={28} />
              </span>
              <span className="min-w-[160px] flex-1 text-white">
                {c.name} <span className="block text-sm text-muted">{c._count.listings} products · order {c.order}</span>
              </span>
              <ActionForm action={setCategoryIcon} submit={c.iconAt ? 'Change icon' : 'Upload icon'} pendingText="Uploading…" className="flex flex-wrap items-center gap-2" buttonClass="btn btn-ghost btn-sm">
                <input type="hidden" name="id" value={c.id} />
                <label className="sr-only" htmlFor={`icon-${c.id}`}>Icon for {c.name}</label>
                <input id={`icon-${c.id}`} name="icon" type="file" required accept="image/png,image/jpeg,image/webp" className="max-w-[200px] text-xs text-muted file:mr-2 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft" />
              </ActionForm>
              {c.iconAt && (
                <form action={removeCategoryIcon}>
                  <input type="hidden" name="id" value={c.id} />
                  <SubmitButton className="btn btn-ghost btn-sm" pendingText="…">Remove icon</SubmitButton>
                </form>
              )}
              <form action={deleteCategory}>
                <input type="hidden" name="id" value={c.id} />
                <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Delete</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        {!cats.length && <p className="text-muted">No categories yet.</p>}
      </section>
    </>
  );
}
