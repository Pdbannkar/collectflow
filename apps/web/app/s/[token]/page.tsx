'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  BadgeCheck, ChevronDown, Flag, Loader2, MessageCircle, Phone, ShieldCheck, X, Zap, AlertTriangle, Clock, CheckCircle2,
} from 'lucide-react';
import { StatusView, StatusInstalment, InstalmentState, demoStatusView } from '@/lib/status-view';
import { STORAGE_KEY, migrate } from '@/lib/store';

const REPORT_REASONS = [
  'Wrong amount debited',
  'Debited but shown unpaid',
  'I did not approve this AutoPay',
  'Cannot reach the business',
  'Want to cancel AutoPay',
  'Other',
];
const DEMO_REPORTS_KEY = 'collectflow_demo_reports';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const d2 = (s: string) => new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
const d1 = (s: string) => new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const FREQ: Record<string, string> = {
  DAILY: 'day', WEEKLY: 'week', FORTNIGHTLY: '2 weeks', MONTHLY: 'month', QUARTERLY: 'quarter', HALF_YEARLY: '6 months', ANNUALLY: 'year',
};

type Load = { kind: 'loading' } | { kind: 'ok'; view: StatusView } | { kind: 'missing'; message: string };

export default function StatusPage() {
  const { token } = useParams<{ token: string }>();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [slow, setSlow] = useState(false);
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
        setLoad({ kind: 'missing', message: 'This link is not valid.' });
        return;
      }
      // Demo data saved in this browser (the dashboard preview) answers instantly.
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const view = raw ? demoStatusView(migrate(JSON.parse(raw)), token) : null;
        if (view) {
          setLoad({ kind: 'ok', view });
          return;
        }
      } catch {}
      const t = window.setTimeout(() => setSlow(true), 3000);
      try {
        const r = await fetch(`/api/public/status/${encodeURIComponent(token)}`, { cache: 'no-store' });
        const body = await r.json().catch(() => null);
        if (cancelled) return;
        if (r.ok && body?.data) setLoad({ kind: 'ok', view: body.data });
        else if (r.status === 404) setLoad({ kind: 'missing', message: 'This link is not valid or has been replaced by a newer one.' });
        else setLoad({ kind: 'missing', message: 'Could not load your payment status right now. Please try again in a few minutes.' });
      } catch {
        if (!cancelled) setLoad({ kind: 'missing', message: 'Could not load your payment status. Please check your internet and try again.' });
      } finally {
        window.clearTimeout(t);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50 via-slate-50 to-slate-50">
      <div className="max-w-md mx-auto px-4 pb-10">
        <header className="flex items-center justify-between py-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-600 text-white flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <h1 className="text-lg font-extrabold text-slate-900">Track your autopay</h1>
          </div>
          {load.kind === 'ok' && (
            <button onClick={() => setReporting(true)} className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700">
              <Flag className="w-3.5 h-3.5" /> Report
            </button>
          )}
        </header>

        {load.kind === 'loading' && (
          <div className="py-24 text-center text-slate-500 text-sm">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-brand-600" />
            {slow ? 'Still loading. The server is waking up, this can take up to a minute…' : 'Loading your payment status…'}
          </div>
        )}

        {load.kind === 'missing' && (
          <div className="mt-10 bg-white rounded-2xl shadow-sm border border-slate-100 p-6 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-3" />
            <p className="font-bold text-slate-900">Link not available</p>
            <p className="text-sm text-slate-500 mt-1">{load.message}</p>
            <p className="text-xs text-slate-400 mt-4">Ask the business to send you a new status link.</p>
          </div>
        )}

        {load.kind === 'ok' && <StatusBody view={load.view} />}

        <footer className="text-center text-[11px] text-slate-400 mt-8">
          Powered by <span className="font-semibold text-slate-500">CollectFlow</span> by Unicorn Techlabs
          <br />
          Payments are processed by a regulated payment gateway. CollectFlow never holds your money.
        </footer>
      </div>

      {reporting && <ReportSheet token={token} demo={load.kind === 'ok' && !!load.view.demo} onClose={() => setReporting(false)} />}
    </div>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`bg-white rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-100 ${className}`}>{children}</section>;
}

function StatusBody({ view }: { view: StatusView }) {
  const { business, customer, plan, summary, instalments } = view;
  const [moreCustomer, setMoreCustomer] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const overdue = instalments.filter((i) => i.state === 'OVERDUE');
  const failing = instalments.find((i) => i.state === 'RETRY_SCHEDULED' || i.state === 'FAILED' || i.state === 'DUE');

  // History + the next 3 upcoming; the rest behind "Show all"
  const list = useMemo(() => {
    const firstFuture = instalments.findIndex((i) => i.state === 'SCHEDULED' || i.state === 'NOTIFIED' || i.state === 'PAUSED');
    if (showAll || firstFuture === -1) return instalments;
    return instalments.slice(0, firstFuture + 3);
  }, [instalments, showAll]);

  const base = summary.total ?? summary.paid + summary.scheduled + summary.overdue + summary.paused;
  const pct = base > 0 ? Math.min(100, Math.round((summary.paid / base) * 100)) : 0;

  const pill = planPill(plan.method, plan.status, plan.mandateStatus);
  const waBiz = business.phone
    ? `https://wa.me/91${business.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(`Hello ${business.name}, this is ${customer.name} about my payments for ${plan.name}.`)}`
    : null;
  const payHref =
    view.payLink ||
    (business.phone
      ? `https://wa.me/91${business.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(`Hello ${business.name}, I want to pay my overdue amount of ${inr(summary.overdue)} for ${plan.name}. Please share a payment link.`)}`
      : null);

  return (
    <div className="space-y-3">
      {view.demo && (
        <p className="text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2">
          Preview from your demo data. Customers will see this page with live data once payments are saved on the server.
        </p>
      )}

      {/* Business */}
      <Card className="p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Business</p>
        <div className="flex items-center justify-between gap-3 mt-1">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 truncate">{business.name}</span>
              {business.verified && <BadgeCheck className="w-4 h-4 text-brand-600 flex-shrink-0" aria-label="Verified business" />}
            </div>
            {business.phone && <p className="text-sm text-slate-500">+91 {business.phone}</p>}
          </div>
          {business.phone && (
            <div className="flex gap-2 flex-shrink-0">
              <a href={`tel:+91${business.phone.replace(/\D/g, '').slice(-10)}`} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Phone className="w-3.5 h-3.5" /> Call
              </a>
              <a href={waBiz!} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </a>
            </div>
          )}
        </div>
      </Card>

      {/* Customer */}
      <Card>
        <button onClick={() => setMoreCustomer((v) => !v)} className="w-full p-4 flex items-center justify-between text-left" aria-expanded={moreCustomer}>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Customer</p>
            <p className="font-bold text-slate-900 mt-1">{customer.name}</p>
            <p className="text-sm text-slate-500">+91 {customer.phone}</p>
          </div>
          <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${moreCustomer ? 'rotate-180' : ''}`} />
        </button>
        {moreCustomer && (
          <dl className="px-4 pb-4 grid grid-cols-2 gap-y-2 text-sm border-t border-slate-100 pt-3">
            <dt className="text-slate-500">Plan</dt>
            <dd className="text-right font-semibold text-slate-900">{plan.name}</dd>
            <dt className="text-slate-500">Amount</dt>
            <dd className="text-right font-semibold text-slate-900">{inr(plan.amount)} / {FREQ[plan.frequency] ?? plan.frequency.toLowerCase()}</dd>
            <dt className="text-slate-500">Started</dt>
            <dd className="text-right font-semibold text-slate-900">{d2(plan.startDate)}</dd>
            {customer.ref && (
              <>
                <dt className="text-slate-500">Reference</dt>
                <dd className="text-right font-semibold text-slate-900">{customer.ref}</dd>
              </>
            )}
          </dl>
        )}
      </Card>

      {/* Summary */}
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${pill.cls}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" /> {pill.label}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
            {plan.method === 'UPI_AUTOPAY' ? (
              <>
                <span className="font-black italic tracking-tight text-[12px]"><span className="text-slate-800">UPI</span></span> AutoPay
              </>
            ) : (
              'Manual payments'
            )}
          </span>
        </div>

        <div className="flex items-end justify-between mt-4">
          <div>
            <p className="text-xs text-slate-500">{summary.total !== null ? 'Total amount' : `Per ${FREQ[plan.frequency] ?? 'period'}`}</p>
            <p className="text-2xl font-extrabold text-slate-900">{inr(summary.total ?? plan.amount)}</p>
          </div>
          <div className="text-right relative">
            <p className="text-xs text-slate-500">Paid</p>
            <button onClick={() => setBreakdown((v) => !v)} className="text-2xl font-extrabold text-emerald-600 underline decoration-dashed decoration-1 underline-offset-4" aria-expanded={breakdown}>
              {inr(summary.paid)}
            </button>
            {breakdown && (
              <div className="absolute right-0 top-full mt-1 z-10 w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-left text-xs space-y-1">
                <div className="flex justify-between"><span className="text-slate-500">By AutoPay</span><span className="font-bold">{inr(summary.paidAutopay)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Paid directly</span><span className="font-bold">{inr(summary.paidManual)}</span></div>
              </div>
            )}
          </div>
        </div>

        <div className="h-2 rounded-full bg-slate-100 mt-3 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600" style={{ width: `${pct}%` }} />
        </div>

        <div className="grid grid-cols-3 gap-2 mt-4 text-center">
          <Mini label="Scheduled" value={inr(summary.scheduled)} />
          <Mini label="Overdue" value={inr(summary.overdue)} tone={summary.overdue > 0 ? 'text-rose-600' : undefined} />
          <Mini label="Paused" value={inr(summary.paused)} tone={summary.paused > 0 ? 'text-amber-600' : undefined} />
        </div>
      </Card>

      {/* What needs attention */}
      {overdue.length > 0 && (
        <Card className="p-4 border-rose-200 bg-rose-50/60">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-bold text-rose-900">{inr(summary.overdue)} overdue</p>
              <p className="text-sm text-rose-800">
                {overdue.length === 1 ? `Instalment due on ${d1(overdue[0].dueDate)} was not collected.` : `${overdue.length} instalments were not collected.`} Please pay to avoid late fees.
              </p>
              {payHref && (
                <a href={payHref} target="_blank" rel="noreferrer noopener" className="mt-3 inline-flex items-center justify-center w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold">
                  Pay now
                </a>
              )}
              {!payHref && <p className="text-sm text-rose-800 mt-2 font-semibold">Please contact {business.name} to pay.</p>}
            </div>
          </div>
        </Card>
      )}
      {!overdue.length && failing && (failing.failureReason || failing.nextRetryAt) && (
        <Card className="p-4 border-amber-200 bg-amber-50/60">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-amber-900">
              <p className="font-bold">Last debit of {inr(failing.amount)} did not go through</p>
              {failing.failureReason && <p>Reason: {failing.failureReason}</p>}
              {failing.nextRetryAt && <p>Next try: {when(failing.nextRetryAt)}. Please keep enough balance in your account.</p>}
            </div>
          </div>
        </Card>
      )}

      {/* Instalments */}
      <Card className="overflow-hidden">
        <h2 className="px-4 pt-4 pb-2 text-sm font-bold text-slate-900">Instalments</h2>
        <ul className="divide-y divide-slate-100">
          {list.map((i) => (
            <InstalmentRow key={i.no} i={i} />
          ))}
        </ul>
        {list.length < instalments.length && (
          <button onClick={() => setShowAll(true)} className="w-full py-3 text-sm font-semibold text-brand-700 border-t border-slate-100 hover:bg-slate-50">
            Show all {instalments.length} instalments
          </button>
        )}
      </Card>

      <p className="text-[11px] text-slate-400 text-center flex items-center justify-center gap-1">
        <ShieldCheck className="w-3.5 h-3.5" /> Updated {when(view.generatedAt)}. Bank account details are never shown here.
      </p>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-sm font-bold ${tone ?? 'text-slate-900'}`}>{value}</p>
    </div>
  );
}

const STATE: Record<InstalmentState, { label: string; badge: string; text: string }> = {
  PAID: { label: 'Paid', badge: 'bg-emerald-500 text-white', text: 'text-emerald-700' },
  SCHEDULED: { label: 'Scheduled', badge: 'bg-slate-100 text-slate-500', text: 'text-slate-500' },
  NOTIFIED: { label: 'Debit soon', badge: 'bg-indigo-100 text-indigo-700', text: 'text-indigo-700' },
  DUE: { label: 'Due today', badge: 'bg-indigo-100 text-indigo-700', text: 'text-indigo-700' },
  PROCESSING: { label: 'Processing', badge: 'bg-indigo-100 text-indigo-700', text: 'text-indigo-700' },
  FAILED: { label: 'Failed', badge: 'bg-amber-100 text-amber-700', text: 'text-amber-700' },
  RETRY_SCHEDULED: { label: 'Retry scheduled', badge: 'bg-amber-100 text-amber-700', text: 'text-amber-700' },
  OVERDUE: { label: 'Overdue', badge: 'bg-rose-500 text-white', text: 'text-rose-600' },
  PAUSED: { label: 'Paused', badge: 'bg-amber-50 text-amber-600', text: 'text-amber-600' },
  CANCELLED: { label: 'Cancelled', badge: 'bg-slate-100 text-slate-400', text: 'text-slate-400' },
};

function InstalmentRow({ i }: { i: StatusInstalment }) {
  const [open, setOpen] = useState(false);
  const st = STATE[i.state];
  const sub =
    i.state === 'PAID'
      ? `Paid on ${d1(i.paidOn ?? i.dueDate)}`
      : i.state === 'RETRY_SCHEDULED' && i.nextRetryAt
        ? `${i.failureReason ? `${i.failureReason} · ` : ''}Retry ${when(i.nextRetryAt)}`
        : i.state === 'FAILED' || i.state === 'OVERDUE'
          ? i.failureReason || st.label
          : st.label;
  const hasDetail = i.attempts.length > 0;

  return (
    <li>
      <button onClick={() => hasDetail && setOpen((v) => !v)} className={`w-full px-4 py-3 flex items-center gap-3 text-left ${hasDetail ? 'hover:bg-slate-50' : 'cursor-default'}`} aria-expanded={hasDetail ? open : undefined}>
        <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${st.badge}`}>
          {i.state === 'PAID' ? <CheckCircle2 className="w-4 h-4" /> : i.no}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-slate-900">{d2(i.dueDate)}</span>
          <span className={`block text-xs truncate ${st.text}`}>{sub}</span>
        </span>
        <span className="text-right flex-shrink-0">
          <span className="block text-sm font-bold text-slate-900">{inr(i.amount)}</span>
          {i.method && (
            <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${i.method === 'Autopay' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>
              {i.method}
            </span>
          )}
        </span>
      </button>
      {open && (
        <ul className="px-4 pb-3 pl-[3.75rem] space-y-1 text-xs text-slate-600">
          {i.attempts.map((a, n) => (
            <li key={a.at + n}>
              <span className={a.ok ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                {a.ok ? '✓' : '✕'} {n === 0 ? 'AutoPay attempt' : `Retry ${n}`}
              </span>{' '}
              · {when(a.at)}
              {a.reason && ` · ${a.reason}`}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function planPill(method: string, status: string, mandate: string | null) {
  if (status === 'CANCELLED' || mandate === 'REVOKED' || mandate === 'CANCELLED') return { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600' };
  if (status === 'COMPLETED') return { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700' };
  if (status === 'PAUSED' || mandate === 'PAUSED') return { label: 'Paused', cls: 'bg-amber-50 text-amber-700' };
  if (method === 'UPI_AUTOPAY' && mandate !== 'ACTIVE') return { label: 'Awaiting approval', cls: 'bg-indigo-50 text-indigo-700' };
  return { label: 'Active', cls: 'bg-emerald-50 text-emerald-700' };
}

function ReportSheet({ token, demo, onClose }: { token: string; demo: boolean; onClose: () => void }) {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone && !/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter a 10-digit mobile number, or leave it empty.');
      return;
    }
    setState('sending');
    setError('');
    const payload = { reason, ...(message.trim() ? { message: message.trim() } : {}), ...(phone ? { contactPhone: phone } : {}) };
    if (demo) {
      const list = JSON.parse(localStorage.getItem(DEMO_REPORTS_KEY) || '[]');
      list.unshift({ ...payload, token, at: new Date().toISOString() });
      localStorage.setItem(DEMO_REPORTS_KEY, JSON.stringify(list.slice(0, 50)));
      setState('done');
      return;
    }
    try {
      const r = await fetch(`/api/public/status/${encodeURIComponent(token)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const b = await r.json().catch(() => null);
        throw new Error(r.status === 429 ? 'Too many reports from this device. Please try again later.' : [b?.message].flat()[0] || 'Could not send your report.');
      }
      setState('done');
    } catch (err: any) {
      setState('error');
      setError(err?.message || 'Could not send your report.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="report-title" className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 id="report-title" className="text-base font-bold text-slate-900">Report a problem</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Close">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {state === 'done' ? (
          <div className="text-center py-6">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <p className="font-bold text-slate-900">Report received</p>
            <p className="text-sm text-slate-500 mt-1">The CollectFlow team will look into it{phone ? ' and may call you' : ''}.</p>
            <button onClick={onClose} className="mt-4 px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold">Close</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-slate-500">This goes to CollectFlow, not only to the business. Use it if something is wrong with your payments.</p>
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-slate-500 mb-1">What is the problem?</legend>
              {REPORT_REASONS.map((r) => (
                <label key={r} className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm cursor-pointer ${reason === r ? 'border-brand-500 bg-brand-50 text-slate-900 font-semibold' : 'border-slate-200 text-slate-700'}`}>
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-brand-600" />
                  {r}
                </label>
              ))}
            </fieldset>
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Details (optional)</span>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Mobile number to call you back (optional)</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" placeholder="10-digit mobile" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </label>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <button type="submit" disabled={state === 'sending'} className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-bold">
              {state === 'sending' ? 'Sending…' : 'Send report'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
