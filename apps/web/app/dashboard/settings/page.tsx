'use client';

import React from 'react';
import { BadgeCheck, Bell, Building2, CreditCard, Lock, RotateCw, Wallet } from 'lucide-react';
import { useStore, INDUSTRIES, Industry, MAX_ATTEMPTS, NotifyEvent } from '@/lib/store';
import { EVENT_LABEL, EVENT_HELP } from '@/lib/status-view';
import { Card, Field, inputCls, PageHeader } from '@/components/ui';
import { cn } from '@/lib/utils';
import { BusinessKyc, useKyc } from '@/components/business-kyc';
import { SettingsExtras } from '@/components/settings-extras';

const AUTO_EVENTS: NotifyEvent[] = [
  'PRE_DEBIT_NOTICE', 'PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'RETRY_SCHEDULED', 'PAYMENT_OVERDUE', 'MANDATE_ACTIVE', 'MANDATE_PAUSED', 'MANDATE_CANCELLED',
];

export default function SettingsPage() {
  const { settings, updateSettings, loadSample, resetDemo, cfg, live } = useStore();
  // The bank account was matched to the business name, so the name is locked once it is verified.
  const nameLocked = !!useKyc(live).kyc?.bank?.verified;

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="Settings" subtitle="Changes are saved automatically." />

      {/* Business type */}
      <Section icon={<Building2 className="w-5 h-5 text-brand-600" />} title="Your business" text="CollectFlow changes its words and options to fit your business.">
        <Field label="Business name" hint={nameLocked ? 'Locked after bank verification. Contact CollectFlow support to change it.' : undefined}>
          <input className={cn(inputCls, nameLocked && 'bg-slate-50 text-slate-500')} readOnly={nameLocked} value={settings.businessName} onChange={(e) => updateSettings({ businessName: e.target.value })} />
        </Field>
        <div className="mt-3">
          <Field label="Business mobile number" hint="Shown on your customers' payment status page so they can call or WhatsApp you.">
            <input
              className={inputCls}
              inputMode="numeric"
              placeholder="10-digit mobile"
              value={settings.businessPhone ?? ''}
              onChange={(e) => updateSettings({ businessPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
            />
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-2 mt-4">
          {(Object.keys(INDUSTRIES) as Industry[]).map((k) => {
            const ind = INDUSTRIES[k];
            const on = settings.industry === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => updateSettings({ industry: k })}
                className={cn('text-left p-3.5 rounded-xl border', on ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 hover:bg-slate-50')}
              >
                <span className="block text-sm font-bold text-slate-900">{ind.label}</span>
                <span className="block text-xs text-slate-500 mt-0.5">{ind.hint}</span>
                <span className="block text-[11px] text-slate-400 mt-1">
                  Calls payments &quot;{ind.due}&quot; · {ind.customers}
                  {ind.lockedMandate && ' · locked mandates'}
                </span>
              </button>
            );
          })}
        </div>
        <div className={cn('flex flex-wrap gap-2 mt-4', live && 'hidden')}>
          <button type="button" onClick={() => loadSample(settings.industry)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Load sample {cfg.label} data
          </button>
          <button type="button" onClick={resetDemo} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-500 hover:bg-slate-50">
            Reset demo
          </button>
        </div>
      </Section>

      {/* KYC */}
      {live && (
        <Section icon={<BadgeCheck className="w-5 h-5 text-emerald-600" />} title="Business verification" text="Checked instantly with government and bank records. Each check is done once.">
          <BusinessKyc />
        </Section>
      )}

      {/* Gateway */}
      <Section icon={<CreditCard className="w-5 h-5 text-brand-600" />} title="Payment gateway" text="All AutoPay mandates, debits and payment links go through PayU.">
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
          <div>
            <span className="text-sm font-bold text-slate-900 block">PayU · UPI AutoPay &amp; payment links</span>
            <span className="text-xs text-slate-500 block mt-0.5">Test mode. Add your PayU merchant key and salt on the server (PAYU_MERCHANT_KEY, PAYU_SALT) to go live.</span>
          </div>
          <span className="text-xs font-bold text-amber-700 bg-amber-50 px-3 py-1 rounded-lg ring-1 ring-amber-200 whitespace-nowrap">Test mode</span>
        </div>
        <div className="mt-3 p-3.5 rounded-xl border border-slate-200 text-sm flex gap-2.5">
          <Lock className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
          <span className="text-slate-600">
            {cfg.lockedMandate
              ? 'Loans & EMI: new mandates are created as locked (irrevocable), so borrowers cannot pause or cancel them from their UPI app. Confirm eligibility with PayU for your licence.'
              : 'Customers can pause or cancel normal AutoPay from their UPI app. You get an alert and their score drops. Locked mandates are only available for Loans & EMI.'}
          </span>
        </div>
      </Section>

      {/* Retry + overdue */}
      <Section icon={<RotateCw className="w-5 h-5 text-orange-600" />} title="AutoPay retries & overdue" text="Follows NPCI rules: one attempt plus three retries, only in non-peak hours.">
        <ol className="grid sm:grid-cols-5 gap-2 text-xs">
          {[
            ['Day −1', 'Pre-debit notice to customer'],
            ['Day 0 · 7 AM', 'Attempt 1'],
            ['Day 0 · 2 PM', 'Retry 1'],
            ['Day 1 · 7 AM', 'Retry 2'],
            ['Day 2 · 10 PM', 'Retry 3 (last)'],
          ].map(([t, d]) => (
            <li key={t} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="block font-bold text-slate-900">{t}</span>
              <span className="text-slate-500">{d}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-slate-500 mt-2">You can also re-hit the mandate yourself while any of the {MAX_ATTEMPTS} tries are left.</p>
        <div className="grid sm:grid-cols-2 gap-4 mt-4">
          <Field label="Mark as overdue after" hint="Days after the due date.">
            <select className={inputCls} value={settings.graceDays} onChange={(e) => updateSettings({ graceDays: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 7].map((n) => (
                <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'}</option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      {/* Late fee */}
      <Section icon={<Wallet className="w-5 h-5 text-rose-600" />} title="Late fee" text="Added automatically to late payments. You can waive it for any payment.">
        <Toggle label="Charge a late fee" checked={settings.lateFee.enabled} onChange={(v) => updateSettings({ lateFee: { ...settings.lateFee, enabled: v } })} />
        {settings.lateFee.enabled && (
          <div className="grid grid-cols-2 gap-4 mt-4">
            <Field label="Amount (₹)">
              <input type="number" min={0} className={inputCls} value={settings.lateFee.amount} onChange={(e) => updateSettings({ lateFee: { ...settings.lateFee, amount: Math.max(0, Number(e.target.value) || 0) } })} />
            </Field>
            <Field label="When late by (days)">
              <input type="number" min={1} className={inputCls} value={settings.lateFee.afterDays} onChange={(e) => updateSettings({ lateFee: { ...settings.lateFee, afterDays: Math.max(1, Number(e.target.value) || 1) } })} />
            </Field>
          </div>
        )}
      </Section>

      {/* Messages */}
      <Section icon={<Bell className="w-5 h-5 text-emerald-600" />} title="WhatsApp messages" text="Sent automatically from the CollectFlow WhatsApp number. Every message has a Check Payment Status button that opens the customer's status page.">
        <div className="space-y-2">
          {AUTO_EVENTS.map((e) => (
            <Toggle
              key={e}
              label={EVENT_LABEL[e]}
              hint={EVENT_HELP[e]}
              checked={settings.notify?.[e] !== false}
              onChange={(v) => updateSettings({ notify: { ...settings.notify, [e]: v } })}
            />
          ))}
        </div>
        <p className="text-xs text-slate-500 mt-3">
          WhatsApp charges a small fee for each message. For daily plans, turn off &quot;Payment received&quot; to save cost: customers already get a debit SMS from their bank.
        </p>
      </Section>

      <SettingsExtras />
    </div>
  );
}

function Section({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-4">
        {icon}
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-sm text-slate-500">{text}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
      <span>
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {hint && <span className="block text-xs text-slate-500 mt-0.5">{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-brand-600" />
    </label>
  );
}
