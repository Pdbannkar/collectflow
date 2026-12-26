import React from 'react';
import { BadgeCheck, Mail, MapPin, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import { BrandIcon, Logo } from './brand';

export interface PublicPage {
  slug: string;
  name: string;
  category: string;
  city?: string | null;
  approved: boolean;
  page: {
    about: string;
    services: { name: string; price: string }[];
    refundPolicy: string;
    phone: string;
    email: string;
    address: string;
  };
}

const KIND: Record<string, string> = {
  SCHOOL: 'School', TUITION: 'Coaching & tuition', MESS: 'Mess & tiffin', RENT: 'Rent & PG', MOBILE_SHOP: 'Mobile shop',
  ELECTRONICS: 'Electronics', MEMBERSHIP: 'Membership', LENDING: 'Finance', OTHER: 'Business',
};

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
      <h2 className="text-base font-extrabold text-slate-900 mb-3">{title}</h2>
      {children}
    </section>
  );
}

/** One business's public page. Also used as the owner's preview in Settings. */
export function BusinessPageView({ data }: { data: PublicPage }) {
  const { page } = data;
  const wa = `https://wa.me/91${page.phone}?text=${encodeURIComponent(`Hello ${data.name}, I have a question about my payment.`)}`;
  return (
    <div className="bg-[#F8F9FB] text-slate-900">
      <header className="bg-gradient-to-br from-brand-600 to-brand-800 text-white">
        <div className="max-w-3xl mx-auto px-5 py-9 sm:py-12">
          <p className="text-sm font-semibold text-white/80">
            {KIND[data.category] ?? 'Business'}
            {data.city ? ` in ${data.city}` : ''}
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-extrabold tracking-tight break-words">{data.name}</h1>
          {data.approved && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
              <BadgeCheck className="w-4 h-4" /> Approved on CollectFlow
            </p>
          )}
          {page.phone && (
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={`tel:+91${page.phone}`} className="inline-flex items-center gap-2 rounded-xl bg-white text-brand-700 px-5 py-3 text-sm font-bold hover:bg-brand-50">
                <Phone className="w-4 h-4" /> Call
              </a>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/50 px-5 py-3 text-sm font-bold hover:bg-white/10">
                <MessageCircle className="w-4 h-4" /> WhatsApp
              </a>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-6 space-y-4">
        {page.about && (
          <Block title="About us">
            <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line break-words">{page.about}</p>
          </Block>
        )}

        {page.services.length > 0 && (
          <Block title="Services and fees">
            <ul className="divide-y divide-slate-100">
              {page.services.map((s, i) => (
                <li key={i} className="py-3 first:pt-0 last:pb-0 flex justify-between gap-4 text-sm">
                  <span className="font-semibold min-w-0 break-words">{s.name}</span>
                  {s.price && <span className="text-slate-600 text-right tabular-nums">{s.price}</span>}
                </li>
              ))}
            </ul>
          </Block>
        )}

        <Block title="How to pay">
          <p className="flex gap-3 text-sm leading-relaxed text-slate-700">
            <ShieldCheck className="w-5 h-5 text-[#0F9D58] flex-shrink-0" />
            <span>
              {data.name} sends you a payment link for your plan. Check the business name and amount before you approve it. Never share your UPI PIN or
              OTP with anyone.
            </span>
          </p>
        </Block>

        {page.refundPolicy && (
          <Block title="Refunds and cancellation">
            <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line break-words">{page.refundPolicy}</p>
          </Block>
        )}

        <Block title="Contact">
          <ul className="space-y-3 text-sm text-slate-700">
            {page.phone && (
              <li className="flex gap-3"><Phone className="w-4 h-4 mt-0.5 text-brand-600 flex-shrink-0" /><a className="hover:underline" href={`tel:+91${page.phone}`}>+91 {page.phone}</a></li>
            )}
            {page.email && (
              <li className="flex gap-3"><Mail className="w-4 h-4 mt-0.5 text-brand-600 flex-shrink-0" /><a className="hover:underline break-all" href={`mailto:${page.email}`}>{page.email}</a></li>
            )}
            {page.address && (
              <li className="flex gap-3"><MapPin className="w-4 h-4 mt-0.5 text-brand-600 flex-shrink-0" /><span className="break-words min-w-0">{page.address}</span></li>
            )}
          </ul>
        </Block>
      </main>

      <footer className="max-w-3xl mx-auto px-5 pt-2 pb-10 text-xs text-slate-500">
        <div className="flex items-center gap-2 font-semibold text-slate-600">
          Powered by <Logo size="sm" />
        </div>
        <p className="mt-2 leading-relaxed">
          {data.name} wrote this page and is responsible for its services. Payments are processed by a regulated payment gateway.
        </p>
        <p className="mt-2 flex gap-4">
          <a href="/privacy" className="hover:underline">CollectFlow privacy</a>
          <a href="/terms" className="hover:underline">CollectFlow terms</a>
        </p>
      </footer>
    </div>
  );
}

export function PageMessage({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#F8F9FB] flex items-center justify-center p-6 text-center">
      <div className="max-w-sm">
        <BrandIcon className="w-12 h-12" />
        <h1 className="mt-4 text-xl font-extrabold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{text}</p>
        {children}
      </div>
    </main>
  );
}
