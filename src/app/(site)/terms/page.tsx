import Link from 'next/link';
import LegalPage, { ContactLine } from '@/components/LegalPage';
import { PLANS, PLAN_ORDER } from '@/lib/plans';
import { getSettings, whatsappLink } from '@/lib/settings';

export const metadata = { title: 'Terms of Service' };

export default async function TermsPage() {
  const s = await getSettings();
  const contact = <ContactLine email={s.supportEmail} whatsapp={whatsappLink(s.whatsapp)} />;
  const ul = 'list-disc space-y-1.5 pl-5';
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          These terms are the agreement between you and {s.name} (“we”, “us”) for using this website, opening a store on it, buying from a store, or using
          our reseller API. By creating an account or making a purchase you agree to them. If you don’t agree, please don’t use the site.
        </p>
      }
      sections={[
        {
          id: 'what-we-are',
          title: 'What we are',
          body: (
            <>
              <p>
                {s.name} is a platform that lets independent sellers run their own online stores for digital products. Each store is owned and run by its
                seller. Unless a product is clearly sold by us, the seller of a store, not {s.name}, is the one selling to you and is responsible for what they sell.
              </p>
              <p>We provide the storefront, checkout, delivery system, seller tools and dispute process, and we take a commission on each sale.</p>
            </>
          ),
        },
        {
          id: 'accounts',
          title: 'Accounts',
          body: (
            <ul className={ul}>
              <li>You must be at least 18 years old and give true details when you sign up.</li>
              <li>Keep your password private. You are responsible for everything done with your account.</li>
              <li>Tell us straight away if you think someone else has used your account.</li>
              <li>We may suspend or close accounts that break these terms, put other users at risk, or are used for fraud.</li>
            </ul>
          ),
        },
        {
          id: 'allowed',
          title: 'What may and may not be sold',
          body: (
            <>
              <p>Sellers may only sell products they own or have the right to sell. The following are not allowed:</p>
              <ul className={ul}>
                <li>Accounts, logins or data that were hacked, stolen, phished or taken without the real owner’s permission.</li>
                <li>Anything that breaks Nigerian law or the law where the buyer is.</li>
                <li>Personal data of other people, payment card details or bank logins.</li>
                <li>Products meant for fraud, scams, harassment or spam.</li>
              </ul>
              <p>
                Many online services have their own rules about selling or transferring accounts. Buyers and sellers are responsible for following the rules
                of the services they use. We may remove any product or store, without notice, if we believe it breaks these terms.
              </p>
            </>
          ),
        },
        {
          id: 'sellers',
          title: 'Sellers: plans, commission and withdrawals',
          body: (
            <>
              <p>A store is open while its plan is active. Current plans:</p>
              <ul className={ul}>
                {PLAN_ORDER.map((p) => (
                  <li key={p}>
                    <b className="text-white">{PLANS[p].name}</b>: ₦{s.prices[p].toLocaleString()} for {PLANS[p].period}
                  </li>
                ))}
              </ul>
              <ul className={ul}>
                <li>Plans paid online start straight away. Plans paid by bank transfer start once we confirm the payment.</li>
                <li>When a plan ends, the store closes until it is renewed. Products and logs are kept.</li>
                <li>We keep a commission of {s.commissionPercent}% of the price of every item sold. The rest is added to the seller’s balance.</li>
                <li>
                  Sellers can request a withdrawal of their balance (minimum ₦{s.minWithdrawal.toLocaleString()}) to their own bank account. We review and pay
                  withdrawals by hand. We may hold a withdrawal while bad log reports are open, while a store is under review, or if we suspect fraud.
                </li>
                <li>Refunds given to buyers for bad logs are taken from the seller’s balance. A balance can go below zero; it is repaid from later sales.</li>
                <li>Sellers must deliver working products that match their description, and answer buyers’ reports on time.</li>
                <li>
                  {s.reportLimit > 0
                    ? `If a store receives ${s.reportLimit} customer reports, it is paused until the seller pays a ₦${s.reportFee.toLocaleString()} fee.`
                    : 'Customer reports about a store are reviewed by us.'}{' '}
                  We may also suspend stores that repeatedly sell bad products, whatever their report count.
                </li>
                <li>Custom domains bought for a store through us are registered and managed by us for the store while its plan is active.</li>
              </ul>
            </>
          ),
        },
        {
          id: 'buyers',
          title: 'Buyers: payments, delivery and wallets',
          body: (
            <ul className={ul}>
              <li>Prices are in Nigerian naira. Online payments are handled by Flutterwave and Paystack; we never see or store your card details.</li>
              <li>Logs are delivered to your account as soon as payment is confirmed. Copy and secure them straight away.</li>
              <li>An unpaid checkout holds the item for 30 minutes, then the item goes back on sale.</li>
              <li>Wallet money can only be spent in the store where it was added. It is not cash and cannot be withdrawn or moved to another store.</li>
              <li>
                If a log doesn’t work, report it from <b className="text-white">My orders</b> within {s.problemWindowHours} hours. See our{' '}
                <Link href="/refunds" className="text-accent-text">Refund Policy</Link>.
              </li>
            </ul>
          ),
        },
        {
          id: 'api',
          title: 'Reseller API',
          body: (
            <ul className={ul}>
              <li>API keys are given at our discretion and can be revoked at any time.</li>
              <li>Keep your keys secret. Purchases made with your key are charged to your API wallet.</li>
              <li>Don’t overload the API, scrape it beyond normal use, or resell to anyone for unlawful purposes.</li>
              <li>API wallet top-ups are for buying through the API and are not withdrawable.</li>
            </ul>
          ),
        },
        {
          id: 'conduct',
          title: 'Fair use',
          body: (
            <ul className={ul}>
              <li>Don’t try to break into accounts, test stolen cards, attack the website or get around its security.</li>
              <li>Don’t make false reports, fake reviews or chargebacks for products you received and that worked.</li>
              <li>Be respectful in the sellers chat and in messages to buyers and sellers.</li>
            </ul>
          ),
        },
        {
          id: 'liability',
          title: 'Our responsibility',
          body: (
            <>
              <p>
                We work to keep the site running and secure, but we provide it “as is” and can’t promise it will always be available or free of errors.
                Digital accounts can be changed, recovered or disabled by the service they belong to after delivery; we are not responsible for that.
              </p>
              <p>
                As far as the law allows, our total responsibility to you for any claim is limited to the amount you paid us (or, for sellers, the plan fees
                and commission you paid) in the three months before the claim. Nothing in these terms limits rights you have under Nigerian consumer law
                that can’t be limited.
              </p>
            </>
          ),
        },
        {
          id: 'changes',
          title: 'Changes, suspension and law',
          body: (
            <>
              <p>We may update these terms and our prices. The date at the top shows the latest version; continuing to use the site means you accept it.</p>
              <p>We may suspend or close any account or store that breaks these terms. Money owed to a seller for genuine sales is paid out after any refunds and fees.</p>
              <p>These terms are governed by the laws of the Federal Republic of Nigeria.</p>
            </>
          ),
        },
        {
          id: 'contact',
          title: 'Contact',
          body: <p>Questions about these terms? Contact us {contact}.</p>,
        },
      ]}
    />
  );
}
