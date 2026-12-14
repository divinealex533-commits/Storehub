import { requireSeller } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { requestVerification } from '@/app/actions/seller';
import ActionForm from '@/components/ActionForm';
import ImageInput from '@/components/ImageInput';
import PageTitle from '@/components/PageTitle';

export const metadata = { title: 'Get verified' };
export const dynamic = 'force-dynamic';

const ID_TYPES = ['NIN slip or card', "Driver's licence", 'International passport', "Voter's card"];

export default async function VerifyPage() {
  const { store, user } = await requireSeller();
  const last = await prisma.verification.findFirst({ where: { storeId: store.id }, orderBy: { createdAt: 'desc' }, select: { status: true, adminNote: true, createdAt: true } });

  return (
    <>
      <PageTitle title="Get verified ✔">Buyers trust verified stores more and buy faster. The badge shows on your store and every product.</PageTitle>

      {store.verified ? (
        <section className="card flex items-center gap-4 border-success/40 p-6">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F3B2C] text-3xl text-success" aria-hidden="true">✔</span>
          <div>
            <h2 className="font-display text-xl font-bold text-white">Your store is verified</h2>
            <p className="text-sm text-soft">Since {store.verifiedAt ? formatDate(store.verifiedAt) : 'recently'}. Keep selling good logs to keep it.</p>
          </div>
        </section>
      ) : last?.status === 'PENDING' ? (
        <section className="card p-6">
          <h2 className="font-display text-xl font-bold text-white">⏳ Waiting for the admin</h2>
          <p className="mt-1 text-sm text-soft">You sent your request on {formatDate(last.createdAt)}. You’ll get a notification when it’s checked.</p>
        </section>
      ) : (
        <section className="card space-y-4 p-6">
          {last?.status === 'REJECTED' && (
            <p className="rounded-xl bg-[#3A1520]/60 px-4 py-3 text-sm text-soft">
              <b className="text-danger">Your last request wasn’t approved.</b> {last.adminNote ? `Reason: ${last.adminNote}.` : ''} You can try again below.
            </p>
          )}
          <ol className="list-decimal space-y-1 pl-5 text-sm text-soft">
            <li>Fill in your real name and WhatsApp number.</li>
            <li>Add a clear photo of your ID. Only the admin sees it, and it’s deleted as soon as it’s checked.</li>
            <li>The admin may message you on WhatsApp to confirm.</li>
          </ol>
          <ActionForm action={requestVerification} submit="Send for verification" pendingText="Sending…" className="space-y-4">
            <div><label htmlFor="fullName" className="label">Full name (as on your ID)</label><input id="fullName" name="fullName" required defaultValue={user.name} className="input" /></div>
            <div><label htmlFor="phone" className="label">WhatsApp number</label><input id="phone" name="phone" type="tel" required defaultValue={user.phone} className="input" /></div>
            <div>
              <label htmlFor="idType" className="label">Type of ID</label>
              <select id="idType" name="idType" required className="input">
                {ID_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div><label htmlFor="idPhoto" className="label">Photo of your ID</label><ImageInput id="idPhoto" name="idPhoto" required maxSide={1600} /></div>
            <div><label htmlFor="note" className="label">Anything else? (optional)</label><input id="note" name="note" maxLength={300} className="input" placeholder="e.g. I’ve been selling logs since 2022" /></div>
          </ActionForm>
        </section>
      )}
    </>
  );
}
