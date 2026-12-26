'use client';

import { PageMessage } from '@/components/business-page';

export default function ErrorPage() {
  return (
    <PageMessage title="Could not load this page" text="Please try again in a minute.">
      <button onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-brand-600 px-5 py-3 text-sm font-bold text-white hover:bg-brand-700">Try again</button>
    </PageMessage>
  );
}
