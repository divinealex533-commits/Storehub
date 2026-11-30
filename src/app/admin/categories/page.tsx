import { prisma } from '@/lib/db';
import { addCategory, deleteCategory } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Categories' };
export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const cats = await prisma.category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }], include: { _count: { select: { listings: true } } } });
  return (
    <>
      <PageTitle title="Categories">Sellers pick one of these for each product; customers browse by them on the marketplace and in stores.</PageTitle>
      <section className="card p-6">
        <ActionForm action={addCategory} submit="Add category" resetOnOk className="flex flex-wrap items-end gap-3" buttonClass="btn btn-primary">
          <div><label htmlFor="emoji" className="label">Emoji</label><input id="emoji" name="emoji" maxLength={4} placeholder="📸" className="input w-20" /></div>
          <div className="min-w-[200px] flex-1"><label htmlFor="name" className="label">Name</label><input id="name" name="name" required placeholder="Instagram" className="input" /></div>
          <div><label htmlFor="order" className="label">Order</label><input id="order" name="order" type="number" defaultValue={cats.length} className="input w-24" /></div>
        </ActionForm>
      </section>
      <section className="card p-6">
        <ul className="divide-y divide-line">
          {cats.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-3">
              <span className="text-white"><span className="emoji mr-2">{c.emoji}</span>{c.name} <span className="text-sm text-muted">· {c._count.listings} products · order {c.order}</span></span>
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
