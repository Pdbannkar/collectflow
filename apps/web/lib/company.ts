/**
 * Public details of the legal entity behind CollectFlow. Shown on the company site
 * (unicorntechlabs.online), the Privacy Policy and the Terms. Keep them identical to the
 * business registration certificate: Meta's business verification compares them.
 */
export const COMPANY = {
  name: 'Unicorn TechLabs',
  /** Registered business that owns the Unicorn TechLabs brand. */
  legalEntity: 'Pranaav Enterprises',
  type: 'Sole proprietorship',
  domain: 'unicorntechlabs.online',
  website: 'https://unicorntechlabs.online',
  email: 'info@unicorntechlabs.online',
  phone: '+91 92253 60567',
  addressLines: ['Milkat No. 862, Near Laman Wasti', 'Khadakwasla, Pune 411024', 'Maharashtra, India'],
  city: 'Pune',
};

/** Hostnames that show the company site instead of CollectFlow. */
export const COMPANY_HOSTS = ['unicorntechlabs.online', 'www.unicorntechlabs.online'];

export const PRODUCTS = [
  {
    name: 'CollectFlow',
    url: 'https://collectflow.unicorntechlabs.online',
    summary:
      'Recurring payment and instalment collection for Indian businesses: UPI AutoPay mandates, automatic debits, pre-debit notices on WhatsApp and SMS, and a live status page for every customer.',
    audience: 'Schools, coaching institutes, mess and tiffin services, retail EMIs and memberships.',
  },
];
