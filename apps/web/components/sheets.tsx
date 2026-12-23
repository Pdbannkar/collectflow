'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Copy, Lock, MessageCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  useStore, Frequency, PayMode, FREQ_LABEL, FREQ_UNIT, addPeriods, toISODate, dueLabel, shortDate,
} from '@/lib/store';
import { formatCurrency, formatDate } from '@/lib/utils';
import { validatePanFormat, verifyPan } from '@/lib/pan-verification';
import { Sheet, Field, Pills, PrimaryButton, inputCls, DueBadge } from './ui';
import { useKyc } from './business-kyc';
import { CreateMandateWizard, CreditCheckModal } from './mandate-wizard';
import { WalletSheet, SettlementCalendarSheet, HelpSheet } from './prd-sheets';

/** Runs one save at a time: a second tap while the first is still saving does nothing. */
function useSaving() {
  const running = useRef(false);
  const [saving, setSaving] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    try {
      await fn();
    } finally {
      running.current = false;
      setSaving(false);
    }
  };
  return { saving, run };
}

export function GlobalSheets() {
  const { sheet, closeSheet } = useStore();
  if (!sheet) return null;
  if (sheet.type === 'customer') return <CustomerSheet />;
  if (sheet.type === 'plan') return <PlanSheet key={sheet.customerId ?? 'new'} customerId={sheet.customerId} />;
  if (sheet.type === 'promise') return <PromiseSheet key={sheet.dueId} dueId={sheet.dueId} />;
  if (sheet.type === 'mandate') return <CreateMandateWizard initialPhone={sheet.phone ?? ''} initialName={sheet.name ?? ''} onClose={closeSheet} />;
  if (sheet.type === 'wallet') return <WalletSheet />;
  if (sheet.type === 'calendar') return <SettlementCalendarSheet />;
  if (sheet.type === 'help') return <HelpSheet />;
  if (sheet.type === 'credit-report') return <CreditCheckModal phone={sheet.phone ?? ''} name={sheet.name} onClose={closeSheet} />;
  if (sheet.type === 'link') return <LinkSheet key={sheet.url} url={sheet.url} who={sheet.who} phone={sheet.phone} />;
  return <CollectSheet key={`${sheet.customerId}-${sheet.dueId}`} customerId={sheet.customerId} dueId={sheet.dueId} />;
}

// ─── New mandate: one form, then the AutoPay link ───────────────────────
function MandateSheet() {
  const { customers, addCustomer, addPlan, closeSheet, cfg, live } = useStore();
  const { kyc } = useKyc(live);
  const [cname, setCname] = useState('');
  const [phone, setPhone] = useState('');
  const [what, setWhat] = useState(cfg.presets[0]);
  const [amount, setAmount] = useState('');
  const [freq, setFreq] = useState<Frequency>(cfg.defaultFrequency);
  const [openEnded, setOpenEnded] = useState(cfg.defaultOpenEnded);
  const [count, setCount] = useState(12);
  const [start, setStart] = useState(() => toISODate(new Date()));
  const [busy, setBusy] = useState(false);

  const existing = phone.length === 10 ? customers.find((c) => c.phone.replace(/\D/g, '').slice(-10) === phone) : undefined;
  const amt = Number(amount) || 0;
  const cap = kyc?.limits?.perMandate;
  const valid = (existing || cname.trim().length > 1) && phone.length === 10 && amt > 0 && what.trim().length > 0 && (openEnded || count > 0);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      const c = existing ?? (await addCustomer({ name: cname.trim(), phone }));
      if (!c) return;
      const r = await addPlan({
        customerId: c.id, name: what.trim(), amount: amt, frequency: freq, count: openEnded ? null : count, startDate: start, autopay: true,
        contact: { name: c.name, phone: c.phone },
      });
      if (r === 'done') closeSheet();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="New AutoPay mandate" subtitle="Who pays, how much and how often. You get a link and QR to send them." onClose={closeSheet}>
      <form onSubmit={save} className="space-y-5">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Mobile number">
            <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
              <span className="px-3 flex items-center bg-slate-50 text-slate-600 text-sm font-semibold border-r border-slate-200">+91</span>
              <input type="tel" inputMode="numeric" maxLength={10} autoFocus className="w-full px-3.5 py-3 text-sm focus:outline-none" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="98765 43210" />
            </div>
          </Field>
          <Field label={`${cfg.customer} name`}>
            <input className={`${inputCls} disabled:bg-slate-50`} value={existing ? existing.name : cname} disabled={!!existing} onChange={(e) => setCname(e.target.value)} placeholder="e.g. Rahul Sharma" />
            {existing && <p className="text-[11px] text-emerald-700 mt-1">Already in your list.</p>}
          </Field>
        </div>

        <Field label="What is it for?">
          <input className={inputCls} value={what} onChange={(e) => setWhat(e.target.value)} />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {cfg.presets.map((p) => (
              <button type="button" key={p} onClick={() => setWhat(p)} className={`px-3 py-1 rounded-full text-xs font-semibold ${what === p ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {p}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Amount each time">
          <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
            <span className="px-3.5 flex items-center bg-slate-50 text-slate-600 font-bold border-r border-slate-200">₹</span>
            <input type="number" inputMode="numeric" min={1} className="w-full px-3.5 py-3 text-lg font-bold focus:outline-none" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={cap ? String(cap) : '2000'} />
          </div>
          {cap != null && (
            <p className={`text-[11px] mt-1 ${amt > cap ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
              Until your business is approved: up to ₹{cap} per mandate, ₹{kyc?.limits?.total ?? 100} in total.
            </p>
          )}
        </Field>

        <Field label="How often?">
          <Pills value={freq} onChange={setFreq} options={(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'] as Frequency[]).map((f) => ({ value: f, label: FREQ_LABEL[f] }))} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="First payment on">
            <input type="date" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="How many times?">
            <select className={inputCls} value={openEnded ? 'OPEN' : String(count)} onChange={(e) => (e.target.value === 'OPEN' ? setOpenEnded(true) : (setOpenEnded(false), setCount(Number(e.target.value))))}>
              <option value="OPEN">Until I stop it</option>
              {[1, 3, 6, 12, 24, 30, 52, 100, 365].map((n) => (
                <option key={n} value={n}>{n} payment{n > 1 ? 's' : ''}</option>
              ))}
            </select>
          </Field>
        </div>

        <PrimaryButton type="submit" disabled={!valid || busy}>
          {busy ? 'Creating…' : 'Create mandate and get link'}
        </PrimaryButton>
      </form>
    </Sheet>
  );
}

// ─── The AutoPay approval link: QR, copy, WhatsApp ──────────────────────
function LinkSheet({ url, who, phone }: { url: string; who: string; phone?: string }) {
  const { closeSheet, settings } = useStore();
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    import('qrcode')
      .then((Q) => Q.toDataURL(url, { margin: 1, width: 260, errorCorrectionLevel: 'M' }))
      .then((d) => alive && setQr(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [url]);

  const business = settings.businessName || 'us';
  const message = `Hi ${who}, please set up AutoPay for your payments to ${business}. Open this link and approve it once in your UPI app (GPay, PhonePe, Paytm): ${url}`;
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10);
  const wa = `https://wa.me/${digits.length === 10 ? `91${digits}` : ''}?text=${encodeURIComponent(message)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the link is on screen to copy by hand */
    }
  };

  return (
    <Sheet title="AutoPay link ready" subtitle={`Send it to ${who}. They open it, or scan the QR, and approve once in their UPI app.`} onClose={closeSheet}>
      <div className="space-y-5">
        <div className="flex justify-center">
          <div className="p-3 rounded-2xl border border-slate-200 bg-white">
            {qr ? <img src={qr} alt="AutoPay approval QR code" width={220} height={220} /> : <div className="w-[220px] h-[220px] animate-pulse bg-slate-100 rounded-xl" />}
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-600 mb-1">Approval link</div>
          <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden">
            <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="w-full px-3 py-2.5 text-xs font-mono text-slate-700 focus:outline-none" />
            <button type="button" onClick={copy} className="px-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 bg-slate-50 border-l border-slate-200 hover:bg-slate-100">
              <Copy className="w-4 h-4" /> {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <a href={wa} target="_blank" rel="noopener noreferrer" className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] text-white text-sm font-bold">
          <MessageCircle className="w-4 h-4" /> Send on WhatsApp{digits.length === 10 ? ` to ${who}` : ''}
        </a>

        <p className="text-xs text-slate-500">
          The link stays valid until they approve it. You can open it again from the {who === 'your customer' ? 'customer' : `${who}`} page under the plan.
        </p>

        <button type="button" onClick={closeSheet} className="w-full py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">Done</button>
      </div>
    </Sheet>
  );
}

// ─── Add customer: name + phone, everything else optional ───────────────
function CustomerSheet() {
  const { addCustomer, closeSheet, openSheet, cfg, live } = useStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [refId, setRefId] = useState('');
  const [email, setEmail] = useState('');
  const [pan, setPan] = useState('');
  const [panState, setPanState] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');
  const [panMsg, setPanMsg] = useState('');
  const [panDob, setPanDob] = useState('');
  const [panProof, setPanProof] = useState<string | undefined>();
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);

  const valid = name.trim().length > 1 && phone.length === 10;

  const checkPan = async () => {
    const clean = pan.trim().toUpperCase();
    const fmt = validatePanFormat(clean);
    if (!fmt.valid) {
      setPanState('error');
      setPanMsg(fmt.error || 'PAN should look like ABCDE1234F');
      return;
    }
    if (!live) {
      setPanState('error');
      setPanMsg('Sign in to your business account to verify PANs. You can save without it.');
      return;
    }
    if (name.trim().length < 2 || !panDob) {
      setPanState('error');
      setPanMsg('Enter the name as on the PAN card and the date of birth first.');
      return;
    }
    setPanState('checking');
    try {
      const r = await verifyPan(clean, name, panDob);
      setPanState(r.ok ? 'ok' : 'error');
      setPanMsg(r.message);
      setPanProof(r.ok ? r.proof : undefined);
    } catch (err: any) {
      setPanState('error');
      setPanMsg(err?.message || 'Verification is not responding. You can save without it.');
    }
  };

  const { saving, run } = useSaving();

  const resetPan = () => {
    setPanState('idle');
    setPanProof(undefined);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    await run(async () => {
      const c = await addCustomer({
        name: name.trim(),
        phone,
        refId: refId.trim() || undefined,
        email: email.trim() || undefined,
        pan: pan.trim().toUpperCase() || undefined,
        // The server marks the PAN verified only if this proof checks out.
        panVerified: panState === 'ok',
        panProof: panState === 'ok' ? panProof : undefined,
      });
      if (c) setSaved({ id: c.id, name: c.name });
    });
  };

  if (saved) {
    return (
      <Sheet title={`${cfg.customer} added`} onClose={closeSheet}>
        <div className="text-center space-y-5">
          <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
          <div>
            <p className="text-lg font-bold text-slate-900">{saved.name} is saved</p>
            <p className="text-sm text-slate-500 mt-1">Next, choose how much they pay and how often.</p>
          </div>
          <PrimaryButton onClick={() => openSheet({ type: 'plan', customerId: saved.id })}>Set up a payment plan</PrimaryButton>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => openSheet({ type: 'collect', customerId: saved.id })} className="py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Collect one-time
            </button>
            <button onClick={closeSheet} className="py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Done
            </button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={`Add ${cfg.customer.toLowerCase()}`} subtitle="Only name and mobile number are needed." onClose={closeSheet}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Full name">
          <input autoFocus className={inputCls} value={name} onChange={(e) => { setName(e.target.value); resetPan(); }} placeholder="e.g. Sumanth Patel" />
        </Field>
        <Field label="Mobile number" hint="Reminders, AutoPay link and receipts go here on WhatsApp.">
          <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
            <span className="px-3.5 flex items-center bg-slate-50 text-slate-600 font-semibold border-r border-slate-200">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              className="w-full px-3.5 py-3 text-base focus:outline-none"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="98765 43210"
            />
          </div>
        </Field>
        <Field label={`${cfg.ref} (optional)`}>
          <input className={inputCls} value={refId} onChange={(e) => setRefId(e.target.value)} placeholder={cfg.refPlaceholder} />
        </Field>

        <button type="button" onClick={() => setShowMore(!showMore)} className="flex items-center gap-1 text-sm font-semibold text-brand-700">
          <ChevronDown className={`w-4 h-4 transition-transform ${showMore ? 'rotate-180' : ''}`} />
          {showMore ? 'Hide extra details' : 'Add email or PAN (optional)'}
        </button>

        {showMore && (
          <div className="space-y-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <Field label="Email">
              <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" />
            </Field>
            <Field label="PAN card">
              <div className="flex gap-2">
                <input
                  className={`${inputCls} font-mono uppercase tracking-wider`}
                  maxLength={10}
                  value={pan}
                  onChange={(e) => {
                    setPan(e.target.value.toUpperCase());
                    resetPan();
                  }}
                  placeholder="ABCDE1234F"
                />
                <button
                  type="button"
                  onClick={checkPan}
                  disabled={pan.length !== 10 || !panDob || panState === 'checking'}
                  className="px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-1.5"
                >
                  {panState === 'checking' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  Verify
                </button>
              </div>
              <input
                type="date"
                aria-label="Date of birth on the PAN card"
                className={`${inputCls} mt-2`}
                value={panDob}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => {
                  setPanDob(e.target.value);
                  resetPan();
                }}
              />
              <p className="text-xs text-slate-500 mt-1">Date of birth on the PAN card. The full name above must match the card.</p>
              {panState === 'ok' && <p className="text-sm text-emerald-700 mt-1.5 font-medium">✓ {panMsg}</p>}
              {panState === 'error' && <p className="text-sm text-rose-600 mt-1.5">{panMsg}</p>}
            </Field>
          </div>
        )}

        <PrimaryButton type="submit" disabled={!valid || saving}>{saving ? 'Saving…' : `Save ${cfg.customer.toLowerCase()}`}</PrimaryButton>
      </form>
    </Sheet>
  );
}

// ─── New payment plan with a live plain-language summary ────────────────
function PlanSheet({ customerId }: { customerId?: string }) {
  const { customers, addPlan, closeSheet, openSheet, cfg } = useStore();
  const [cust, setCust] = useState(customerId ?? '');
  const [name, setName] = useState(cfg.presets[0]);
  const [amount, setAmount] = useState('');
  const [freq, setFreq] = useState<Frequency>(cfg.defaultFrequency);
  const [openEnded, setOpenEnded] = useState(cfg.defaultOpenEnded);
  const [count, setCount] = useState(12);
  const [start, setStart] = useState(() => toISODate(new Date()));
  const [autopay, setAutopay] = useState(true);
  const { saving, run } = useSaving();

  const amt = Number(amount) || 0;
  const valid = !!cust && amt > 0 && (openEnded || count > 0) && name.trim().length > 0;
  const lastDate = useMemo(() => addPeriods(start, freq, count - 1), [start, freq, count]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    await run(async () => {
      // 'link' means the AutoPay link sheet is now showing: leave it open.
      if ((await addPlan({ customerId: cust, name: name.trim(), amount: amt, frequency: freq, count: openEnded ? null : count, startDate: start, autopay })) === 'done') closeSheet();
    });
  };

  if (customers.length === 0) {
    return (
      <Sheet title="New payment plan" onClose={closeSheet}>
        <p className="text-sm text-slate-600 mb-4">Add a {cfg.customer.toLowerCase()} first, then you can set up their plan.</p>
        <PrimaryButton onClick={() => openSheet({ type: 'customer' })}>Add {cfg.customer.toLowerCase()}</PrimaryButton>
      </Sheet>
    );
  }

  return (
    <Sheet title="New payment plan" subtitle="Decide who pays, how much, and how often." onClose={closeSheet}>
      <form onSubmit={save} className="space-y-5">
        <Field label={cfg.customer}>
          <select className={inputCls} value={cust} onChange={(e) => setCust(e.target.value)}>
            <option value="" disabled>Choose…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>
            ))}
          </select>
          <button type="button" onClick={() => openSheet({ type: 'customer' })} className="text-sm font-semibold text-brand-700 mt-1.5">
            + New {cfg.customer.toLowerCase()}
          </button>
        </Field>

        <Field label="What is it for?">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {cfg.presets.map((p) => (
              <button type="button" key={p} onClick={() => setName(p)} className={`px-3 py-1 rounded-full text-xs font-semibold ${name === p ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {p}
              </button>
            ))}
          </div>
        </Field>

        <Field label={`${cfg.due} amount`}>
          <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
            <span className="px-3.5 flex items-center bg-slate-50 text-slate-600 font-bold border-r border-slate-200">₹</span>
            <input type="number" inputMode="numeric" min={1} className="w-full px-3.5 py-3 text-lg font-bold focus:outline-none" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2000" />
          </div>
        </Field>

        <Field label="How often?">
          <Pills value={freq} onChange={setFreq} options={(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'] as Frequency[]).map((f) => ({ value: f, label: FREQ_LABEL[f] }))} />
        </Field>

        <Field label="For how long?">
          <Pills
            value={openEnded ? 'OPEN' : 'FIXED'}
            onChange={(v) => setOpenEnded(v === 'OPEN')}
            options={[
              { value: 'FIXED', label: 'Fixed number of times' },
              { value: 'OPEN', label: 'Until I stop it' },
            ]}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          {!openEnded && (
            <Field label="How many times?">
              <div className="flex items-center rounded-xl border border-slate-300 overflow-hidden">
                <button type="button" onClick={() => setCount(Math.max(1, count - 1))} className="px-4 py-3 text-lg font-bold text-slate-600 hover:bg-slate-50">−</button>
                <input type="number" min={1} className="w-full text-center text-base font-bold py-3 focus:outline-none" value={count} onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))} />
                <button type="button" onClick={() => setCount(count + 1)} className="px-4 py-3 text-lg font-bold text-slate-600 hover:bg-slate-50">+</button>
              </div>
            </Field>
          )}
          <Field label="First payment on">
            <input type="date" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
        </div>

        <label className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 cursor-pointer hover:bg-slate-50">
          <input type="checkbox" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} className="mt-0.5 w-5 h-5 accent-brand-600" />
          <span>
            <span className="block text-sm font-semibold text-slate-900">Collect automatically (UPI AutoPay via PayU)</span>
            <span className="block text-xs text-slate-500 mt-0.5">
              Customer approves once on WhatsApp. We debit on each due date; if it bounces we retry 3 more times over 3 days, then mark it overdue.
            </span>
            {autopay && cfg.lockedMandate && (
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Lock className="w-3.5 h-3.5" /> Locked mandate: the borrower cannot pause or cancel it.
              </span>
            )}
          </span>
        </label>

        {amt > 0 && (
          <div className="p-4 rounded-2xl bg-brand-50 text-brand-900 text-sm leading-relaxed">
            <strong>{formatCurrency(amt)}</strong> every {FREQ_UNIT[freq]}
            {openEnded ? (
              <>, starting {formatDate(start)}, until you stop it.</>
            ) : (
              <>
                , {count} {count === 1 ? 'time' : 'times'} = <strong>{formatCurrency(amt * count)}</strong> total.
                <br />
                From {formatDate(start)} to {formatDate(lastDate)}.
              </>
            )}
          </div>
        )}

        <PrimaryButton type="submit" disabled={!valid || saving}>{saving ? 'Creating…' : autopay ? 'Create plan & send AutoPay link' : 'Create plan'}</PrimaryButton>
      </form>
    </Sheet>
  );
}

// ─── Record a payment received by hand (cash, UPI, bank, cheque, link) ──
const MODES: { value: PayMode; label: string }[] = [
  { value: 'Cash', label: 'Cash' },
  { value: 'UPI', label: 'UPI / QR' },
  { value: 'Bank Transfer', label: 'Bank transfer' },
  { value: 'Cheque', label: 'Cheque' },
  { value: 'Payment Link', label: 'Payment link' },
];

function CollectSheet({ customerId, dueId }: { customerId?: string; dueId?: string }) {
  const { customers, data, openDues, planById, statusOf, outstandingOf, collect, closeSheet, openSheet, cfg, now, dueById } = useStoreWithData();
  const initialDue = dueId ? dueById(dueId) : undefined;
  const [cust, setCust] = useState(customerId ?? initialDue?.customerId ?? '');
  const dues = cust ? openDues(cust) : [];
  // also allow paying the next upcoming one in advance
  const upcoming = cust
    ? data.dues.filter((d) => d.customerId === cust && statusOf(d) === 'UPCOMING').sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 1)
    : [];
  const choices = [...dues, ...upcoming];
  const [due, setDue] = useState<string>(dueId ?? choices[0]?.id ?? '');
  const selected = choices.find((d) => d.id === due);
  const [amount, setAmount] = useState(selected ? String(outstandingOf(selected)) : '');
  const [mode, setMode] = useState<PayMode>('Cash');
  const [date, setDate] = useState(() => toISODate(new Date()));
  const [ref, setRef] = useState('');
  const [by, setBy] = useState('');
  const { saving, run } = useSaving();
  const [note, setNote] = useState('');

  const pickCustomer = (id: string) => {
    setCust(id);
    const first = openDues(id)[0] ?? data.dues.find((d) => d.customerId === id && statusOf(d) === 'UPCOMING');
    setDue(first?.id ?? '');
    setAmount(first ? String(outstandingOf(first)) : '');
  };

  const pickDue = (id: string) => {
    setDue(id);
    const d = choices.find((x) => x.id === id);
    setAmount(d ? String(outstandingOf(d)) : '');
  };

  const amt = Number(amount) || 0;
  const needsRef = mode !== 'Cash';
  const valid = !!cust && amt > 0 && !!date;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    await run(async () => {
      const ok = await collect({ customerId: cust, dueId: due || undefined, amount: amt, date, mode, ref: ref.trim() || undefined, by: by.trim() || undefined, note: note.trim() || undefined });
      if (ok) closeSheet(); // on an error the form stays open with what was typed
    });
  };

  const totalOpen = dues.reduce((s, d) => s + outstandingOf(d), 0);

  return (
    <Sheet title="Record payment received" subtitle="For money collected outside AutoPay. A receipt is sent automatically." onClose={closeSheet}>
      <form onSubmit={save} className="space-y-5">
        <Field label="From">
          <select autoFocus={!cust} className={inputCls} value={cust} onChange={(e) => pickCustomer(e.target.value)}>
            <option value="" disabled>Choose a {cfg.customer.toLowerCase()}…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>
            ))}
          </select>
          <button type="button" onClick={() => openSheet({ type: 'customer' })} className="text-sm font-semibold text-brand-700 mt-1.5">
            + New {cfg.customer.toLowerCase()}
          </button>
        </Field>

        {cust && (
          <Field label="For">
            <div className="space-y-2">
              {choices.map((d) => {
                const st = statusOf(d);
                const plan = planById(d.planId);
                return (
                  <button
                    type="button"
                    key={d.id}
                    onClick={() => pickDue(d.id)}
                    className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between gap-3 ${due === d.id ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-300 hover:bg-slate-50'}`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-900 truncate">
                        {plan?.name} · {cfg.due} #{d.seq}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {shortDate(d.dueDate)} · {dueLabel(d, st, now)}
                      </span>
                    </span>
                    <span className="text-right flex-shrink-0">
                      <span className="block text-sm font-bold text-slate-900">{formatCurrency(outstandingOf(d))}</span>
                      <DueBadge status={st} />
                    </span>
                  </button>
                );
              })}
              <button type="button" onClick={() => { setDue(''); setAmount(''); }} className={`w-full text-left p-3.5 rounded-xl border text-sm font-semibold ${due === '' ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-300 hover:bg-slate-50'} text-slate-700`}>
                Something else (one-time)
              </button>
              {dues.length > 1 && (
                <p className="text-xs text-slate-500">
                  Total pending: <strong>{formatCurrency(totalOpen)}</strong>. Extra money goes to the next {cfg.dueLower} automatically.
                </p>
              )}
            </div>
          </Field>
        )}

        <Field label="Amount received">
          <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
            <span className="px-3.5 flex items-center bg-slate-50 text-slate-600 font-bold border-r border-slate-200">₹</span>
            <input type="number" inputMode="numeric" min={1} className="w-full px-3.5 py-3 text-2xl font-extrabold focus:outline-none" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </div>
          {selected && amt > 0 && amt < outstandingOf(selected) && (
            <span className="block text-xs text-amber-700 mt-1">Part payment. {formatCurrency(outstandingOf(selected) - amt)} will still be pending.</span>
          )}
        </Field>

        <Field label="How was it paid?">
          <Pills value={mode} onChange={setMode} options={MODES} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date received">
            <input type="date" max={toISODate(new Date())} className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={needsRef ? 'UTR / Ref no.' : 'Receipt no.'}>
            <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Collected by">
            <input className={inputCls} value={by} onChange={(e) => setBy(e.target.value)} placeholder="Staff name" />
          </Field>
          <Field label="Note">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
          </Field>
        </div>

        <PrimaryButton type="submit" disabled={!valid || saving}>{saving ? 'Saving…' : amt > 0 ? `Save ${formatCurrency(amt)}` : 'Save payment'}</PrimaryButton>
      </form>
    </Sheet>
  );
}

// ─── Promise to pay ─────────────────────────────────────────────────────
function PromiseSheet({ dueId }: { dueId: string }) {
  const { dueById, customerById, outstandingOf, setPromise, clearPromise, closeSheet } = useStore();
  const due = dueById(dueId);
  const [date, setDate] = useState(() => due?.promise?.date ?? toISODate(new Date(Date.now() + 2 * 86_400_000)));
  const [note, setNote] = useState(due?.promise?.note ?? '');
  if (!due) return null;
  const c = customerById(due.customerId);

  return (
    <Sheet title="Promise to pay" subtitle={`${c?.name} · ${formatCurrency(outstandingOf(due))} pending`} onClose={closeSheet}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPromise(dueId, date, note.trim() || undefined);
          closeSheet();
        }}
        className="space-y-5"
      >
        <Field label="They promised to pay on" hint="You'll get a reminder that morning. A broken promise lowers their score.">
          <input type="date" min={toISODate(new Date())} className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Note">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Will pay after salary" />
        </Field>
        <PrimaryButton type="submit">Save promise</PrimaryButton>
        {due.promise && (
          <button
            type="button"
            onClick={() => {
              clearPromise(dueId);
              closeSheet();
            }}
            className="w-full py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Remove promise
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** useStore plus the raw data bundle (dues etc.) under `data`. */
function useStoreWithData() {
  const s = useStore();
  return { ...s, data: { dues: s.dues } };
}
