'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Building, Clock, FileText, Landmark, Lock, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/auth';
import { toDdMmYyyy, validatePanFormat } from '@/lib/pan-verification';
import { Field, inputCls } from './ui';
import { cn } from '@/lib/utils';

type Status = 'PENDING' | 'DOCUMENTS_REQUIRED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
type LockField = 'pan' | 'gst' | 'bank' | 'details';

export type KycView = {
  configured: boolean;
  status: Status;
  businessType?: string;
  panNumber?: string;
  gstin?: string;
  udyam?: string;
  panCheck?: { verified: boolean; nameOnPan?: string; aadhaarLinked?: boolean; at?: string };
  gst?: { verified: boolean; legalName?: string; tradeName?: string; state?: string; matchesPan?: boolean; at?: string };
  bank?: { verified: boolean; ifsc: string; last4: string; nameAtBank?: string; match: 'BUSINESS' | 'PAN'; at?: string };
  bankRejected?: { ifsc: string; last4: string; nameAtBank?: string };
  review?: { needed: boolean; reason: string };
  unlocked: LockField[];
  limits: { perMandate: number; total: number } | null;
};

/** The signed-in business's verification state (null while loading, or when not enabled). */
export function useKyc(enabled: boolean) {
  const [kyc, setKyc] = useState<KycView | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!enabled) return;
    api<KycView>('/kyc/business').then(setKyc).catch((e) => setError(e.message || 'Could not load verification status.'));
  }, [enabled]);
  useEffect(reload, [reload]);
  return { kyc, setKyc, error };
}

const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const PERSONAL = ['PROPRIETORSHIP', 'INDIVIDUAL'];

const STATUS_TEXT: Record<Status, { tone: string; text: (k: KycView) => string }> = {
  PENDING: { tone: 'bg-slate-50 border-slate-200 text-slate-700', text: () => 'Sign-up not finished. Verify your PAN and bank account to start AutoPay.' },
  DOCUMENTS_REQUIRED: { tone: 'bg-amber-50 border-amber-200 text-amber-900', text: () => 'Support unlocked a detail for you to change. Verify it again to continue.' },
  UNDER_REVIEW: {
    tone: 'bg-sky-50 border-sky-200 text-sky-900',
    text: (k) => `Under review. Until approved, each AutoPay can be up to ₹${k.limits?.perMandate ?? 10} and ₹${k.limits?.total ?? 100} in total, and collections are paid out after approval.`,
  },
  APPROVED: { tone: 'bg-emerald-50 border-emerald-200 text-emerald-900', text: () => 'Approved. No AutoPay limits, and collections are paid out to your bank account.' },
  REJECTED: { tone: 'bg-rose-50 border-rose-200 text-rose-900', text: () => 'Your business was not approved. Please contact CollectFlow support.' },
  SUSPENDED: { tone: 'bg-rose-50 border-rose-200 text-rose-900', text: () => 'Your business is suspended. Please contact CollectFlow support.' },
};

export function BusinessKyc() {
  const { kyc, setKyc, error } = useKyc(true);
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!kyc) return <p className="text-sm text-slate-500">Loading…</p>;
  const onDone = (r: unknown) => setKyc(r as KycView);
  const s = STATUS_TEXT[kyc.status] ?? STATUS_TEXT.PENDING;

  return (
    <div className="space-y-4">
      <div className={cn('p-3.5 rounded-xl border flex items-start gap-2.5 text-sm', s.tone)}>
        {kyc.status === 'APPROVED' ? <BadgeCheck className="w-5 h-5 flex-shrink-0" /> : <Clock className="w-5 h-5 flex-shrink-0" />}
        <span>{s.text(kyc)}</span>
      </div>
      {kyc.review?.needed && (
        <p className="text-xs text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded-lg px-3 py-2 flex gap-1.5">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" /> Your bank account is in your own name, so our team checks it before payouts start.
        </p>
      )}
      {!kyc.configured && (
        <p className="text-xs text-amber-700 bg-amber-50 ring-1 ring-amber-200 rounded-lg px-3 py-2">Verification is not switched on yet on the server. Checks will fail until it is.</p>
      )}
      <PanCard kyc={kyc} onDone={onDone} />
      <DetailsCard kyc={kyc} onDone={onDone} />
      <GstCard kyc={kyc} onDone={onDone} />
      <BankCard kyc={kyc} onDone={onDone} />
      <p className="text-xs text-slate-500 flex gap-1.5">
        <Lock className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> Verified details are locked. To change one, contact CollectFlow support from your registered email.
      </p>
    </div>
  );
}

function Row({ icon, title, done, locked, detail, children }: { icon: React.ReactNode; title: string; done: boolean; locked: boolean; detail?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon}
          <div className="min-w-0">
            <span className="block text-sm font-bold text-slate-900">{title}</span>
            {detail && <span className="block text-xs text-slate-500">{detail}</span>}
          </div>
        </div>
        {locked ? (
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg ring-1 ring-emerald-200 inline-flex items-center gap-1 whitespace-nowrap">
            <Lock className="w-3.5 h-3.5" /> {done ? 'Verified' : 'Saved'}
          </span>
        ) : (
          !open && (
            <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-700 whitespace-nowrap">
              {done ? 'Change' : 'Add'}
            </button>
          )
        )}
      </div>
      {!locked && open && <div className="mt-4 space-y-3">{children}</div>}
    </div>
  );
}

function useCheck(onDone: (r: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (path: string, json: unknown) => {
    setBusy(true);
    setErr('');
    try {
      onDone(await api(path, { method: 'POST', json }));
    } catch (e: any) {
      setErr(e?.message || 'Could not verify right now.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, run };
}

function Submit({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy || disabled} className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-1.5">
      {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
      {children}
    </button>
  );
}

const isLocked = (kyc: KycView, f: LockField, done: boolean) => done && !kyc.unlocked.includes(f);

function PanCard({ kyc, onDone }: { kyc: KycView; onDone: (r: unknown) => void }) {
  const [pan, setPan] = useState(kyc.panNumber ?? '');
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const { busy, err, run } = useCheck(onDone);
  const ok = validatePanFormat(pan).valid && name.trim().length > 1 && !!dob;
  const p = kyc.panCheck;
  return (
    <Row
      icon={<ShieldCheck className="w-5 h-5 text-brand-600" />}
      title="PAN"
      done={!!p?.verified}
      locked={isLocked(kyc, 'pan', !!p?.verified)}
      detail={p?.verified ? `${kyc.panNumber ?? ''}${p.nameOnPan ? ` · ${p.nameOnPan}` : ''} · ${when(p.at)}${p.aadhaarLinked === false ? ' · not linked to Aadhaar' : ''}` : 'Matched to the name and date of birth'}
    >
      <form onSubmit={(e) => { e.preventDefault(); if (ok) run('/kyc/business/pan', { pan, name, dob: toDdMmYyyy(dob) }); }} className="space-y-3">
        <Field label="PAN"><input className={`${inputCls} font-mono uppercase tracking-wider`} maxLength={10} value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" /></Field>
        <Field label="Name exactly as on the PAN card"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Date of birth" hint="For a firm or company PAN, use the date of registration.">
          <input type="date" className={inputCls} value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} />
        </Field>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <Submit busy={busy} disabled={!ok}>Verify PAN</Submit>
      </form>
    </Row>
  );
}

function DetailsCard({ kyc, onDone }: { kyc: KycView; onDone: (r: unknown) => void }) {
  const [udyam, setUdyam] = useState(kyc.udyam ?? '');
  const [gstin, setGstin] = useState(kyc.gstin ?? '');
  const { busy, err, run } = useCheck(onDone);
  const has = !!kyc.udyam || !!kyc.gstin;
  return (
    <Row
      icon={<FileText className="w-5 h-5 text-brand-600" />}
      title="Udyam / GST numbers"
      done={has}
      locked={isLocked(kyc, 'details', !!kyc.bank?.verified)}
      detail={has ? `${[kyc.udyam, kyc.gstin].filter(Boolean).join(' · ')} (saved, checked later if needed)` : 'Optional. Saved now, checked later only if needed.'}
    >
      <form onSubmit={(e) => { e.preventDefault(); run('/kyc/business/details', { udyam, gstin }); }} className="space-y-3">
        <Field label="Udyam number"><input className={`${inputCls} font-mono uppercase`} value={udyam} onChange={(e) => setUdyam(e.target.value.toUpperCase())} placeholder="UDYAM-MH-12-1234567" /></Field>
        <Field label="GSTIN"><input className={`${inputCls} font-mono uppercase`} maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="27ABCDE1234F1Z5" /></Field>
        {PERSONAL.includes(kyc.businessType ?? '') && udyam.trim() && <p className="text-xs text-amber-700">With a Udyam number, your bank account must be in the business name.</p>}
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <Submit busy={busy}>Save</Submit>
      </form>
    </Row>
  );
}

function GstCard({ kyc, onDone }: { kyc: KycView; onDone: (r: unknown) => void }) {
  const [gstin, setGstin] = useState(kyc.gstin ?? '');
  const { busy, err, run } = useCheck(onDone);
  const g = kyc.gst;
  return (
    <Row
      icon={<Building className="w-5 h-5 text-brand-600" />}
      title="GST check (optional)"
      done={!!g?.verified}
      locked={isLocked(kyc, 'gst', !!g?.verified)}
      detail={g?.verified ? `${kyc.gstin ?? ''} · ${g.legalName ?? g.tradeName ?? ''}${g.matchesPan === false ? ' · issued to a different PAN' : ''}` : 'Confirms your GSTIN is active; its legal name then also counts for the bank-name match'}
    >
      <form onSubmit={(e) => { e.preventDefault(); run('/kyc/business/gst', { gstin }); }} className="space-y-3">
        <Field label="GSTIN"><input className={`${inputCls} font-mono uppercase tracking-wider`} maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="27ABCDE1234F1Z5" /></Field>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <Submit busy={busy} disabled={gstin.trim().length !== 15}>Verify GSTIN</Submit>
      </form>
    </Row>
  );
}

function BankCard({ kyc, onDone }: { kyc: KycView; onDone: (r: unknown) => void }) {
  const [ifsc, setIfsc] = useState('');
  const [account, setAccount] = useState('');
  const [confirm, setConfirm] = useState('');
  const [dob, setDob] = useState('');
  const [panName, setPanName] = useState('');
  const [askName, setAskName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const b = kyc.bank;
  const panDone = !!kyc.panCheck?.verified;
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      onDone(await api('/kyc/business/bank', {
        method: 'POST',
        json: { ifsc, accountNumber: account, ...(panDone ? {} : { dob: toDdMmYyyy(dob), ...(askName && panName.trim() ? { panName: panName.trim() } : {}) }) },
      }));
    } catch (e: any) {
      if (e?.errors?.code === 'PAN_NAME_NEEDED') setAskName(true);
      setErr(e?.message || 'Could not verify right now.');
    } finally {
      setBusy(false);
    }
  };
  const mismatch = confirm.length > 0 && confirm !== account;
  return (
    <Row
      icon={<Landmark className="w-5 h-5 text-brand-600" />}
      title="Bank account for payouts"
      done={!!b?.verified}
      locked={isLocked(kyc, 'bank', !!b?.verified)}
      detail={
        b?.verified ? (
          `${b.ifsc} · ••••${b.last4}${b.nameAtBank ? ` · ${b.nameAtBank}` : ''}${b.match === 'PAN' ? ' · in your own name (being reviewed)' : ''}`
        ) : kyc.bankRejected ? (
          <span className="text-rose-600">Last account was refused: the name at the bank{kyc.bankRejected.nameAtBank ? ` (${kyc.bankRejected.nameAtBank})` : ''} did not match.</span>
        ) : (
          'Must be in your business name. Checked instantly, without sending money.'
        )
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); if (!mismatch) void submit(); }} className="space-y-3">
        <Field label="Account number"><input className={`${inputCls} font-mono`} inputMode="numeric" autoComplete="off" value={account} onChange={(e) => setAccount(e.target.value.replace(/\s/g, ''))} /></Field>
        <Field label="Account number again">
          <input className={`${inputCls} font-mono`} inputMode="numeric" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/\s/g, ''))} onPaste={(e) => e.preventDefault()} />
        </Field>
        {mismatch && <p className="text-sm text-rose-600">The two account numbers are different.</p>}
        <Field label="IFSC"><input className={`${inputCls} font-mono uppercase tracking-wider`} maxLength={11} value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="HDFC0001234" /></Field>
        {!panDone && (
          <Field label="Date of birth on your PAN" hint="Your PAN is confirmed with the name the bank gives us.">
            <input type="date" className={inputCls} value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} />
          </Field>
        )}
        {!panDone && askName && (
          <Field label="Your name as printed on your PAN card" hint="Needed because this account is in another name. The account is not checked again.">
            <input className={inputCls} value={panName} onChange={(e) => setPanName(e.target.value)} />
          </Field>
        )}
        <p className="text-xs text-slate-500">We get the account holder&apos;s name from the bank and keep only the IFSC, the last 4 digits and that name, never the full account number.</p>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <Submit
          busy={busy}
          disabled={(!panDone && (!kyc.panNumber || !dob)) || (askName && panName.trim().length < 2) || ifsc.length !== 11 || account.length < 6 || account !== confirm}
        >
          Verify account
        </Submit>
        {!panDone && !kyc.panNumber && <p className="text-xs text-slate-500">Add your PAN first.</p>}
      </form>
    </Row>
  );
}
