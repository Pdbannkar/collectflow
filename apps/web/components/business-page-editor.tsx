'use client';

import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, Eye, Globe, Plus, Trash2, X } from 'lucide-react';
import { api } from '@/lib/auth';
import { Card, Field, inputCls } from '@/components/ui';
import { BusinessPageView, PublicPage } from '@/components/business-page';
import { cn } from '@/lib/utils';

type Content = PublicPage['page'] & { published: boolean };
type OwnerView = { slug: string; name: string; category: string; blocked: string | null; page: Content };

/** Settings → Business page: write it, preview it, publish it. */
export function BusinessPageEditor({ onSaved }: { onSaved: (message: string) => void }) {
  const [view, setView] = useState<OwnerView | null>(null);
  const [form, setForm] = useState<Content | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);

  const take = (v: OwnerView) => {
    setView(v);
    setForm({ ...v.page, services: v.page.services.length ? v.page.services : [{ name: '', price: '' }] });
  };
  useEffect(() => {
    api<OwnerView>('/business-page').then(take).catch((e) => setError(e.message || 'Could not load your page.'));
  }, []);

  if (!view || !form) return <Card className="p-5 text-sm text-slate-500">{error || 'Loading your page…'}</Card>;

  const set = (patch: Partial<Content>) => setForm({ ...form, ...patch });
  const setService = (i: number, patch: Partial<Content['services'][number]>) =>
    set({ services: form.services.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const live = view.page.published && !view.blocked;
  const link = `${window.location.origin}/b/${view.slug}`;

  const save = async (published: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      take(await api<OwnerView>('/business-page', { method: 'PUT', json: { ...form, published } }));
      onSaved(published ? (live ? 'Page updated.' : 'Your page is public now.') : live ? 'Page hidden from the public.' : 'Draft saved.');
    } catch (e: any) {
      setError(e.message || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      onSaved('Link copied.');
    } catch {
      setError('Could not copy. Press and hold the link to copy it.');
    }
  };

  const quiet = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Globe className="w-5 h-5 text-[#6C3CE9] mt-0.5 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">Your business page</h3>
              <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-bold', live ? 'bg-[#E6F9F0] text-[#0B7A43]' : 'bg-slate-100 text-slate-600')}>
                {live ? 'Public' : 'Not public'}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">A web page for your business, useful if you have no website.</p>
            <p className="mt-3 text-sm font-semibold text-slate-900 break-all select-all">{link}</p>
            {live && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={copy} className={quiet}><Copy className="w-4 h-4" /> Copy link</button>
                <a href={link} target="_blank" rel="noopener noreferrer" className={quiet}><ExternalLink className="w-4 h-4" /> Open page</a>
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <Field label="About your business">
          <textarea className={inputCls} rows={4} maxLength={600} value={form.about} onChange={(e) => set({ about: e.target.value })} placeholder="What you do, who it is for, and since when" />
        </Field>

        <div>
          <p className="text-sm font-semibold text-slate-700 mb-1.5">Services and fees</p>
          <div className="space-y-3">
            {form.services.map((s, i) => (
              <div key={i} className="flex flex-wrap sm:flex-nowrap gap-2">
                <input aria-label={`Service ${i + 1}`} className={cn(inputCls, 'min-w-0 basis-full sm:basis-0 sm:flex-[3]')} maxLength={80} value={s.name} onChange={(e) => setService(i, { name: e.target.value })} placeholder="Service" />
                <input aria-label={`Fee ${i + 1}`} className={cn(inputCls, 'min-w-0 flex-1 sm:flex-[2]')} maxLength={40} value={s.price} onChange={(e) => setService(i, { price: e.target.value })} placeholder="₹ per month" />
                <button type="button" aria-label={`Remove service ${i + 1}`} onClick={() => set({ services: form.services.filter((_, n) => n !== i) })} className="p-2.5 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-[#DC2626]">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          {form.services.length < 10 && (
            <button type="button" onClick={() => set({ services: [...form.services, { name: '', price: '' }] })} className="mt-2 inline-flex items-center gap-1.5 py-2 text-sm font-bold text-[#6C3CE9]">
              <Plus className="w-4 h-4" /> Add service
            </button>
          )}
        </div>

        <Field label="Refund and cancellation terms" hint="Write your real rules. Customers and the payment gateway will read them.">
          <textarea className={inputCls} rows={4} maxLength={1000} value={form.refundPolicy} onChange={(e) => set({ refundPolicy: e.target.value })} placeholder="When you give a refund, how many days it takes, and how to cancel" />
        </Field>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Public phone number">
            <input className={inputCls} inputMode="numeric" value={form.phone} onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit mobile" />
          </Field>
          <Field label="Public email">
            <input className={inputCls} type="email" maxLength={120} value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
        </div>
        <Field label="Public address">
          <textarea className={inputCls} rows={2} maxLength={300} value={form.address} onChange={(e) => set({ address: e.target.value })} />
        </Field>
        <p className="text-xs text-slate-500">Anyone can see the phone, email and address after you publish. Change them if you don&apos;t want your personal details shown.</p>

        {view.blocked && <p className="rounded-xl bg-[#FEF3C7] p-3 text-sm text-amber-900">{view.blocked} You can save a draft now.</p>}
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-1">
          <button type="button" disabled={busy || !!view.blocked} onClick={() => save(true)} className="rounded-xl bg-[#6C3CE9] px-5 py-3 text-sm font-bold text-white hover:bg-[#5b21b6] disabled:opacity-50">
            {busy ? 'Saving…' : live ? 'Update page' : 'Publish page'}
          </button>
          <button type="button" onClick={() => setPreview(true)} className={quiet}><Eye className="w-4 h-4" /> Preview</button>
          <button type="button" disabled={busy} onClick={() => save(false)} className={quiet}>{live ? 'Hide page' : 'Save draft'}</button>
        </div>
      </Card>

      {preview && (
        <div role="dialog" aria-modal="true" aria-label="Page preview" className="fixed inset-0 z-[60] overflow-y-auto bg-[#F8F9FB]">
          <div className="sticky top-0 z-10 flex items-center justify-between bg-slate-900 px-5 py-3 text-sm font-bold text-white">
            Preview
            <button type="button" onClick={() => setPreview(false)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 hover:bg-white/25">
              <X className="w-4 h-4" /> Close
            </button>
          </div>
          <BusinessPageView data={{ ...view, approved: false, page: { ...form, services: form.services.filter((s) => s.name.trim()) } }} />
        </div>
      )}
    </div>
  );
}
