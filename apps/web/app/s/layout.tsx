import type { Metadata } from 'next';

// Status links are private to one customer: keep them out of search engines, and don't leak
// the token in the Referer header when the customer taps Call / WhatsApp / Pay.
export const metadata: Metadata = {
  title: 'Track your autopay · CollectFlow',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function StatusLayout({ children }: { children: React.ReactNode }) {
  return children;
}
