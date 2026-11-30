import { prisma } from '@/lib/db';
import { addBankAccount, toggleBankAccount } from '@/app/actions/admin';
import ActionForm from '@/components/ActionForm';
import PageTitle from '@/components/PageTitle';
import SubmitButton from '@/components/SubmitButton';

export const metadata = { title: 'Bank accounts' };
export const dynamic = 'force-dynamic';

export default async function BankAccountsPage() {
  const banks = await prisma.bankAccount.findMany({ orderBy: { createdAt: 'asc' } });
  return (
    <>
      <PageTitle title="Bank accounts">Where sellers send their subscription payments (₦15,000 / ₦40,000 / ₦120,000).</PageTitle>
      <section className="card p-6">
        <ActionForm action={addBankAccount} submit="Add account" resetOnOk>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><label htmlFor="bankName" className="label">Bank</label><input id="bankName" name="bankName" required placeholder="e.g. Moniepoint" className="input" /></div>
            <div><label htmlFor="accountNumber" className="label">Account number</label><input id="accountNumber" name="accountNumber" required inputMode="numeric" className="input" /></div>
            <div><label htmlFor="accountName" className="label">Account name</label><input id="accountName" name="accountName" required className="input" /></div>
          </div>
        </ActionForm>
      </section>
      <section className="card p-6">
        <ul className="divide-y divide-line">
          {banks.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 py-3">
              <div><div className="font-mono text-lg text-white">{b.accountNumber}</div><div className="text-sm text-muted">{b.bankName} · {b.accountName}</div></div>
              <form action={toggleBankAccount}>
                <input type="hidden" name="id" value={b.id} />
                <input type="hidden" name="active" value={String(!b.active)} />
                <SubmitButton className={`badge cursor-pointer ${b.active ? 'bg-[#0F3B2C] text-success' : 'bg-line text-soft'}`} pendingText="…">{b.active ? 'Shown to sellers' : 'Hidden'}</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        {!banks.length && <p className="text-muted">No bank accounts yet. Add one so sellers can pay.</p>}
      </section>
    </>
  );
}
