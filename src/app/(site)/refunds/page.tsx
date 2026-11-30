import LegalPage, { ContactLine } from '@/components/LegalPage';
import { getSettings, whatsappLink } from '@/lib/settings';

export const metadata = { title: 'Refund Policy' };

export default async function RefundsPage() {
  const s = await getSettings();
  const contact = <ContactLine email={s.supportEmail} whatsapp={whatsappLink(s.whatsapp)} />;
  const ul = 'list-disc space-y-1.5 pl-5';
  return (
    <LegalPage
      title="Refund Policy"
      intro={<p>Digital products are delivered instantly, so refunds work a little differently from physical goods. Here is exactly what happens in each case.</p>}
      sections={[
        {
          id: 'bad-log',
          title: 'A log you bought doesn’t work',
          body: (
            <>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>Go to <b className="text-white">My account → My orders</b> and press <b className="text-white">Log not working? Report it</b> within {s.problemWindowHours} hours of buying.</li>
                <li>The seller has {s.sellerReplyHours} hours to either give you a <b className="text-white">replacement</b> (a fresh log of the same product) or a <b className="text-white">refund</b> of the item price to your wallet.</li>
                <li>If the seller says the log works and you disagree, or the seller doesn’t answer in time, press <b className="text-white">Ask the admin to decide</b>.</li>
                <li>We will look at the case and replace, refund or close it. Our decision is final.</li>
              </ol>
              <p>Only report a log after following the seller’s instructions in the product description and the log’s details.</p>
            </>
          ),
        },
        {
          id: 'not-refundable',
          title: 'When we can’t give a refund',
          body: (
            <ul className={ul}>
              <li>The report is made after the {s.problemWindowHours}-hour window.</li>
              <li>The log worked when delivered but was later changed, recovered or disabled after you used it (for example, after you changed its details or broke the service’s rules).</li>
              <li>You changed your mind or bought the wrong product.</li>
              <li>The product clearly matched its description.</li>
            </ul>
          ),
        },
        {
          id: 'wallet',
          title: 'Where refunds go',
          body: (
            <ul className={ul}>
              <li>Refunds are added to your wallet in the store you bought from, so you can buy again straight away.</li>
              <li>Reseller API purchases are refunded to your API wallet.</li>
              <li>Wallet money is not cash and can’t be withdrawn to a bank account.</li>
              <li>If you paid but an item sold out before your payment was confirmed, the full amount is refunded to your wallet automatically.</li>
            </ul>
          ),
        },
        {
          id: 'failed',
          title: 'Failed or double payments',
          body: (
            <p>
              If you were charged but your order or top-up didn’t appear, wait a few minutes and refresh. If it still doesn’t show, contact us {contact} with
              your payment reference. If the payment never reached us, it is reversed by Flutterwave or Paystack under their own rules, usually within a few
              working days.
            </p>
          ),
        },
        {
          id: 'sellers',
          title: 'Seller plans and fees',
          body: (
            <ul className={ul}>
              <li>Store plans start as soon as they are paid, so they are not refundable once the store is active, including if you stop using it early.</li>
              <li>If you paid for a plan by mistake and your store hasn’t been activated yet, contact us and we will refund it.</li>
              <li>The report fee is not refundable once your store has been reopened.</li>
              <li>Refunds given to your buyers are taken from your balance, and our {s.commissionPercent}% commission on that item is returned too.</li>
            </ul>
          ),
        },
        {
          id: 'contact',
          title: 'Need help?',
          body: <p>Contact the seller first from <b className="text-white">My account → Help</b>. If you can’t settle it, contact us {contact}.</p>,
        },
      ]}
    />
  );
}
