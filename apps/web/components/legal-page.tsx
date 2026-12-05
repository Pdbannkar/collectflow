import Link from 'next/link';
import { COMPANY } from '../lib/company';

/** Shared frame for the Privacy Policy and Terms pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-[#0F1E3D] text-white">
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between">
          <span className="font-extrabold tracking-tight">{COMPANY.name}</span>
          <nav className="flex gap-4 text-sm text-slate-300">
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            <Link href="/terms" className="hover:text-white">Terms</Link>
          </nav>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-6 py-10">
        <h1 className="text-3xl font-extrabold">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: {updated}</p>
        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-slate-900 [&_h2]:mt-8 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
          {children}
        </div>
      </main>
      <footer className="border-t border-slate-200 text-xs text-slate-500">
        <div className="max-w-3xl mx-auto px-6 py-6">
          {COMPANY.name}, {COMPANY.addressLines.join(', ')}. Contact: {COMPANY.email}
        </div>
      </footer>
    </div>
  );
}
