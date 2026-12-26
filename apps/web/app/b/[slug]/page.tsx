import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { BusinessPageView, PublicPage } from '@/components/business-page';

export const dynamic = 'force-dynamic';

const API = process.env.NEXT_PUBLIC_API_URL || 'https://collectflow-api-xgur.onrender.com';

/** Always read fresh, so an unpublished or suspended business disappears at once. */
const load = cache(async (slug: string): Promise<PublicPage | null> => {
  const r = await fetch(`${API}/api/v1/public/business/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Business page request failed (${r.status})`);
  return (await r.json()).data;
});

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const data = await load(params.slug);
  if (!data) return { title: 'Page not available | CollectFlow', robots: { index: false } };
  return {
    title: `${data.name}${data.city ? `, ${data.city}` : ''}`,
    description: data.page.about.slice(0, 155),
    robots: { index: data.approved, follow: data.approved }, // search engines only after our approval
  };
}

export default async function BusinessPage({ params }: { params: { slug: string } }) {
  const data = await load(params.slug);
  if (!data) notFound();
  return (
    <div className="min-h-screen bg-[#F8F9FB]">
      <BusinessPageView data={data} />
    </div>
  );
}
