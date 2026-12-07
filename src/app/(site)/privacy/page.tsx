import LegalPage, { ContactLine } from '@/components/LegalPage';
import { getSettings, whatsappLink } from '@/lib/settings';

export const metadata = { title: 'Privacy Policy' };

export default async function PrivacyPage() {
  const s = await getSettings();
  const contact = <ContactLine email={s.supportEmail} whatsapp={whatsappLink(s.whatsapp)} />;
  const ul = 'list-disc space-y-1.5 pl-5';
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          This policy explains what personal information {s.name} collects, why, who we share it with, and the choices you have. We follow the Nigeria
          Data Protection Act 2023. We only collect what we need to run the site.
        </p>
      }
      sections={[
        {
          id: 'collect',
          title: 'What we collect',
          body: (
            <ul className={ul}>
              <li><b className="text-white">Buyers:</b> your name, email address, password (stored only as a one-way hash), orders, wallet activity and reports you send.</li>
              <li><b className="text-white">Sellers:</b> your name, email, WhatsApp number, store details, bank account details for withdrawals, payment proofs you upload, and messages in the sellers chat.</li>
              <li><b className="text-white">Resellers:</b> your name, email, phone number, API usage and purchases.</li>
              <li><b className="text-white">Payments:</b> the amount, date, status and reference of each payment. Card and bank details are entered on Flutterwave’s or Paystack’s own pages; we never receive or store them.</li>
              <li><b className="text-white">Security data:</b> your IP address and login attempts, used to stop abuse such as password guessing.</li>
            </ul>
          ),
        },
        {
          id: 'use',
          title: 'How we use it',
          body: (
            <ul className={ul}>
              <li>To create your account, process payments and deliver what you buy.</li>
              <li>To pay sellers, collect fees and keep financial records.</li>
              <li>To handle reports and disputes between buyers and sellers.</li>
              <li>To keep the site secure and prevent fraud.</li>
              <li>To contact you about your account, orders or important changes. We don’t send marketing messages without your permission.</li>
            </ul>
          ),
        },
        {
          id: 'share',
          title: 'Who we share it with',
          body: (
            <>
              <ul className={ul}>
                <li><b className="text-white">The store you buy from:</b> the seller sees your name, email, orders and reports in their store, so they can serve you.</li>
                <li><b className="text-white">Payment providers:</b> Flutterwave and Paystack, to process your payments.</li>
                <li><b className="text-white">Hosting:</b> our website and database providers (Vercel and Neon), which store data for us on secure servers that may be outside Nigeria.</li>
                <li><b className="text-white">The law:</b> when we are legally required to, or to protect users from fraud.</li>
              </ul>
              <p>We do not sell your personal information.</p>
            </>
          ),
        },
        {
          id: 'security',
          title: 'How we protect it',
          body: (
            <ul className={ul}>
              <li>All traffic to the site is encrypted (HTTPS).</li>
              <li>Passwords are stored as one-way hashes, so no one can read them, including us.</li>
              <li>Log passwords and details stored for sale are encrypted until they are delivered.</li>
              <li>Accounts are locked for a while after repeated wrong passwords, and admin accounts can be protected with two-step login.</li>
            </ul>
          ),
        },
        {
          id: 'cookies',
          title: 'Cookies',
          body: <p>We only use cookies that keep you logged in and keep the site secure. We don’t use advertising or tracking cookies.</p>,
        },
        {
          id: 'keep',
          title: 'How long we keep it',
          body: (
            <p>
              We keep your information while your account is open. Payment and order records may be kept for up to 6 years after that, for accounting,
              tax and fraud-prevention reasons. Other information is deleted or anonymised when it is no longer needed.
            </p>
          ),
        },
        {
          id: 'rights',
          title: 'Your rights',
          body: (
            <>
              <p>Under the Nigeria Data Protection Act you can ask us to:</p>
              <ul className={ul}>
                <li>give you a copy of the personal information we hold about you;</li>
                <li>correct information that is wrong;</li>
                <li>delete your information, where we don’t need to keep it by law;</li>
                <li>stop using it for a particular purpose.</li>
              </ul>
              <p>Contact us {contact}. You can also complain to the Nigeria Data Protection Commission.</p>
            </>
          ),
        },
        {
          id: 'changes',
          title: 'Changes to this policy',
          body: <p>If we change this policy, we will update the date at the top. For important changes we will also tell you on the site.</p>,
        },
      ]}
    />
  );
}
