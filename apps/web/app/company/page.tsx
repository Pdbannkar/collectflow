import type { Metadata } from 'next';
import Link from 'next/link';
import { COMPANY, PRODUCTS } from '../../lib/company';

export const metadata: Metadata = {
  title: `${COMPANY.name} | Software products for Indian businesses`,
  description: `${COMPANY.name} is a ${COMPANY.city}-based technology firm that builds software products for Indian businesses, including CollectFlow.`,
};

export default function CompanyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-[#0F1E3D] text-white">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
          <span className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0E9FB5] to-[#19C9B0] flex items-center justify-center font-extrabold text-[#0F1E3D]">
              U
            </span>
            <span className="font-extrabold text-lg tracking-tight">{COMPANY.name}</span>
          </span>
          <nav className="flex gap-5 text-sm text-slate-300">
            <a href="#products" className="hover:text-white">Products</a>
            <a href="#contact" className="hover:text-white">Contact</a>
          </nav>
        </div>
        <div className="max-w-5xl mx-auto px-6 pt-10 pb-16">
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight max-w-2xl">
            Software that helps Indian businesses get paid and run smoothly.
          </h1>
          <p className="mt-4 text-slate-300 max-w-2xl">
            {COMPANY.name} is a technology firm based in {COMPANY.city}, India. We design, build and operate
            software products for small and growing businesses.
          </p>
        </div>
      </header>

      <main className="flex-1">
        <section id="products" className="max-w-5xl mx-auto px-6 py-14">
          <h2 className="text-2xl font-extrabold">Our products</h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            {PRODUCTS.map((p) => (
              <div key={p.name} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <h3 className="text-lg font-bold">{p.name}</h3>
                <p className="mt-2 text-sm text-slate-600">{p.summary}</p>
                <p className="mt-2 text-xs text-slate-500">Built for: {p.audience}</p>
                <a href={p.url} className="mt-4 inline-block text-sm font-semibold text-brand-700 hover:underline">
                  Visit {p.name} →
                </a>
              </div>
            ))}
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">
              More products for Indian businesses are in development.
            </div>
          </div>
        </section>

        <section className="bg-white border-y border-slate-200">
          <div className="max-w-5xl mx-auto px-6 py-14 grid gap-8 sm:grid-cols-3">
            <div>
              <h3 className="font-bold">What we do</h3>
              <p className="mt-2 text-sm text-slate-600">
                We build and run cloud software (SaaS). Our products work with licensed payment gateways and messaging
                providers; we do not hold customer money.
              </p>
            </div>
            <div>
              <h3 className="font-bold">How we work</h3>
              <p className="mt-2 text-sm text-slate-600">
                Customer data stays private to each business that uses our products, is encrypted in transit and is
                never sold.
              </p>
            </div>
            <div>
              <h3 className="font-bold">Who we are</h3>
              <p className="mt-2 text-sm text-slate-600">
                {COMPANY.name} is a brand of {COMPANY.legalEntity}, a {COMPANY.type.toLowerCase()} registered in India.
              </p>
            </div>
          </div>
        </section>

        <section id="contact" className="max-w-5xl mx-auto px-6 py-14">
          <h2 className="text-2xl font-extrabold">Contact</h2>
          <dl className="mt-6 grid gap-6 sm:grid-cols-3 text-sm">
            <div>
              <dt className="font-semibold text-slate-500">Business name</dt>
              <dd className="mt-1">{COMPANY.name} ({COMPANY.legalEntity})</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Address</dt>
              <dd className="mt-1">
                {COMPANY.addressLines.map((l) => (
                  <span key={l} className="block">{l}</span>
                ))}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Email and phone</dt>
              <dd className="mt-1">
                <a href={`mailto:${COMPANY.email}`} className="block text-brand-700 hover:underline">{COMPANY.email}</a>
                <a href={`tel:${COMPANY.phone.replace(/\s/g, '')}`} className="block">{COMPANY.phone}</a>
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="bg-slate-950 text-slate-400 text-xs">
        <div className="max-w-5xl mx-auto px-6 py-8 flex flex-col sm:flex-row gap-3 justify-between">
          <span>© {new Date().getFullYear()} {COMPANY.name}. All rights reserved.</span>
          <span className="flex gap-4">
            <Link href="/privacy" className="hover:text-white">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-white">Terms of Service</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
