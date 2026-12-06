import type { Metadata } from 'next';
import { LegalPage } from '../../components/legal-page';
import { COMPANY } from '../../lib/company';

export const metadata: Metadata = { title: `Terms of Service | ${COMPANY.name}` };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="6 December 2026">
      <p>
        These terms apply to the software products of {COMPANY.name}, a brand of {COMPANY.legalEntity} (a {COMPANY.type.toLowerCase()}) based in{' '}
        {COMPANY.city}, India, including CollectFlow. By creating an account or using a product you agree to them.
      </p>

      <h2>The service</h2>
      <p>
        CollectFlow is software that helps businesses (merchants) set up recurring payments from their customers through UPI
        AutoPay, track instalments and send payment notices. Payments are processed by our licensed payment gateway, PayU,
        and settled directly to the merchant&apos;s bank account. {COMPANY.name} is not a bank or NBFC and does not hold
        merchants&apos; or customers&apos; money.
      </p>

      <h2>Fees</h2>
      <p>
        CollectFlow charges 1% of each successful debit, which includes the payment gateway fee, plus 18% GST. The fee is
        shown before you start and may change with 30 days&apos; notice.
      </p>

      <h2>Merchant responsibilities</h2>
      <ul>
        <li>Give true business details and keep your login secure.</li>
        <li>Collect only amounts your customers have agreed to, and get their consent before adding them and messaging them.</li>
        <li>Handle refunds and disputes with your customers, and follow the rules of NPCI, RBI and the payment gateway.</li>
        <li>Do not use the service for anything illegal, for gambling, or to send spam.</li>
      </ul>

      <h2>Messages</h2>
      <p>
        Pre-debit notices and payment updates are sent on WhatsApp or SMS on the merchant&apos;s behalf. Merchants can turn
        individual message types off in their settings.
      </p>

      <h2>Availability and liability</h2>
      <p>
        We work to keep the service running but cannot promise it will never be interrupted. To the extent the law allows,
        our total liability is limited to the fees you paid us in the 3 months before the claim. We are not responsible for
        delays or failures caused by banks, NPCI, the payment gateway or messaging providers.
      </p>

      <h2>Ending the service</h2>
      <p>
        You can close your account at any time. We may suspend accounts that break these terms or the law. Data is handled
        after closure as described in our Privacy Policy.
      </p>

      <h2>Law and disputes</h2>
      <p>These terms are governed by Indian law. Courts in {COMPANY.city}, Maharashtra have jurisdiction.</p>

      <h2>Contact</h2>
      <p>
        {COMPANY.name}, {COMPANY.addressLines.join(', ')}. Email:{' '}
        <a className="text-brand-700 underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>, phone {COMPANY.phone}.
      </p>
    </LegalPage>
  );
}
