import type { Metadata } from 'next';
import { LegalPage } from '../../components/legal-page';
import { COMPANY } from '../../lib/company';

export const metadata: Metadata = { title: `Privacy Policy | ${COMPANY.name}` };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="6 December 2026">
      <p>
        This policy explains how {COMPANY.name} (&quot;we&quot;, &quot;us&quot;), a brand of {COMPANY.legalEntity} (a {COMPANY.type.toLowerCase()}) based in{' '}
        {COMPANY.city}, India, handles personal data in its products, including CollectFlow. It is written to meet the
        Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.
      </p>

      <h2>Who is responsible</h2>
      <p>
        For data about businesses that sign up (merchants), we decide how it is used. For data about a merchant&apos;s own
        customers, the merchant decides, and we process it on the merchant&apos;s instructions to run the service.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Merchant account: owner name, mobile number, business name, business type, address and settings.</li>
        <li>
          Merchant&apos;s customers: name, mobile number, plan and instalment details, payment and mandate status, and the
          messages sent to them about their payments.
        </li>
        <li>Technical data: login times, IP address and device information, used for security and fraud prevention.</li>
      </ul>
      <p>We do not collect card numbers, UPI PINs or bank passwords. Those are entered only on the payment gateway&apos;s own pages.</p>

      <h2>How we use it</h2>
      <ul>
        <li>To log people in with one-time codes sent by WhatsApp or SMS.</li>
        <li>To set up UPI AutoPay mandates, collect scheduled payments and show their status.</li>
        <li>
          To send customers service messages such as pre-debit notices, payment receipts, failed-payment alerts and status
          links. These are transactional, not marketing.
        </li>
        <li>To bill merchants for the service, keep records required by law, and keep the service secure.</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>Only with service providers needed to run the product, under contract:</p>
      <ul>
        <li>PayU, our payment gateway, to create mandates and process payments.</li>
        <li>Meta (WhatsApp Business Platform) and SMS providers, to deliver messages and login codes.</li>
        <li>Supabase, Render and Vercel, which host our database and servers. Our database is stored in India (Mumbai region).</li>
      </ul>
      <p>We do not sell personal data or use it for advertising. We disclose data to authorities only when the law requires it.</p>

      <h2>How long we keep it</h2>
      <p>
        We keep data while the merchant&apos;s account is active. After an account is closed we delete or anonymise it within
        90 days, except payment and tax records, which we keep for as long as Indian law requires (usually 8 years).
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit (HTTPS), each merchant can see only its own data, login codes are stored hashed, and
        access to production systems is restricted.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to see, correct or delete your personal data, withdraw consent, or nominate someone to act for you. If
        you are a merchant&apos;s customer, you can also contact the merchant directly. To stop WhatsApp messages, ask the
        merchant or write to us.
      </p>

      <h2>Grievance officer</h2>
      <p>
        Grievance Officer, {COMPANY.name}, {COMPANY.addressLines.join(', ')}. Email:{' '}
        <a className="text-brand-700 underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. We reply within 30 days.
      </p>

      <h2>Changes</h2>
      <p>We will post any change to this policy on this page and update the date above.</p>
    </LegalPage>
  );
}
