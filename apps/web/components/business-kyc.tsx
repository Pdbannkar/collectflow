'use client';

import React, { useEffect, useState } from 'react';
import { BadgeCheck, Building, Landmark, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/auth';
import { toDdMmYyyy, validatePanFormat } from '@/lib/pan-verification';
import { Field, inputCls } from './ui';
import { cn } from '@/lib/utils';

type KycView = {
  configured: boolean;
  panNumber?: string;
  gstin?: string;
  panCheck?: { verified: boolean; aadhaarLinked?: boolean; at?: string };
  gst?: { verified: boolean; status?: string; legalName?: string; tradeName?: string; state?: string; matchesPan?: boolean; at?: string };
  bank?: { verified: boolean; ifsc: string; last4: string; nameAtBank?: string; nameMatch?: boolean; at?: string };
};

const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function BusinessKyc() {
  const [kyc, setKyc] = useState<KycView | null>(null);
  const [loadErr, setLoadErr] = useState('');

  useEffect(() => {
    api<KycView>('/kyc/business').then(setKyc).catch((e) => setLoadErr(e.message || 'Could not load verification status.'));
  }, []);

  if (loadErr) return <p className="text-sm text-rose-600">{loadErr}</p>;
  if (!kyc) return <p className="text-sm text-slate-500">Loading…</p>;

  const done = [kyc.panCheck?.verified, kyc.gst?.verified, kyc.bank?.verified].filter(Boolean).length;
  const verified = !!kyc.panCheck?.verified && !!kyc.bank?.verified;

  return (
    <div className="space-y-4">
      <div className={cn('p-3.5 rounded-xl border flex items-center gap-2.5 text-sm', verified ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200')}>
        <BadgeCheck className={cn('w-5 h-5 flex-shrink-0', verified ? 'text-emerald-600' : 'text-slate-400')} />
        <span className={verified ? 'text-emerald-900 font-semibold' : 'text-slate-600'}>
          {verified ? 'Verified business: your PAN and payout bank account are confirmed.' : `${done} of 3 checks done. Verify your PAN and bank account to get the Verified badge.`}
        </span>
      </div>
      {!kyc.configured && (
        <p className="text-xs text-amber-700 bg-amber-50 ring-1 ring-amber-200 rounded-lg px-3 py-2">Verification is not switched on yet on the server. Checks will fail until it is.</p>
      )}
      <PanCard kyc={kyc} onDone={(r) => setKyc(r as KycView)} />
      <GstCard kyc={kyc} onDone={(r) => setKyc(r as KycView)} />
      <BankCard kyc={kyc} onDone={(r) => setKyc(r as KycView)} />
    </div>
  );
}

function Row({ icon, title, done, detail, children }: { icon: React.ReactNode; title: string; done: boolean; detail?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon}
          <div className="min-w-0">
            <span className="block text-sm font-bold text-slate-900">{title}</span>
            {detail && <span className="block text-xs text-slate-500 truncate">{detail}</span>}
          </div>
        </div>
        {done ? (
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg ring-1 ring-emerald-200 inline-flex items-center gap-1 whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified
          </span>
        ) : (
          !open && (
            <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-700 whitespace-nowrap">
              Verify
            </button>
          )
        )}
      </div>
      {!done && open && <div className="mt-4 space-y-3">{children}</div>}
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
      detail={p?.verified ? `${kyc.panNumber ?? ''} · checked ${when(p.at)}${p.aadhaarLinked === false ? ' · not linked to Aadhaar' : ''}` : 'Business or proprietor PAN, matched to the name and date of birth'}
    >
      <form onSubmit={(e) => { e.preventDefault(); if (ok) run('/kyc/business/pan', { pan, name, dob: toDdMmYyyy(dob) }); }} className="space-y-3">
        <Field label="PAN">
          <input className={`${inputCls} font-mono uppercase tracking-wider`} maxLength={10} value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" />
        </Field>
        <Field label="Name exactly as on the PAN card">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Date of birth" hint="For a firm or company PAN, use the date of registration.">
          <input type="date" className={inputCls} value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} />
        </Field>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <Submit busy={busy} disabled={!ok}>Verify PAN</Submit>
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
      title="GST (optional)"
      done={!!g?.verified}
      detail={
        g?.verified
          ? `${kyc.gstin ?? ''} · ${g.legalName ?? g.tradeName ?? ''}${g.state ? ` · ${g.state}` : ''}${g.matchesPan === false ? ' · issued to a different PAN' : ''}`
          : 'Only if your business is registered for GST'
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); run('/kyc/business/gst', { gstin }); }} className="space-y-3">
        <Field label="GSTIN">
          <input className={`${inputCls} font-mono uppercase tracking-wider`} maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="27ABCDE1234F1Z5" />
        </Field>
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
  const [holder, setHolder] = useState('');
  const { busy, err, run } = useCheck(onDone);
  const b = kyc.bank;
  const mismatch = confirm.length > 0 && confirm !== account;
  return (
    <Row
      icon={<Landmark className="w-5 h-5 text-brand-600" />}
      title="Bank account for payouts"
      done={!!b?.verified}
      detail={
        b?.verified
          ? `${b.ifsc} · ••••${b.last4}${b.nameAtBank ? ` · ${b.nameAtBank}` : ''}${b.nameMatch === false ? ' · name differs from your business' : ''}`
          : 'Checked instantly, without sending money. Collections are paid here.'
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); if (!mismatch) run('/kyc/business/bank', { ifsc, accountNumber: account, holderName: holder || undefined }); }} className="space-y-3">
        <Field label="Account holder name">
          <input className={inputCls} value={holder} onChange={(e) => setHolder(e.target.value)} />
        </Field>
        <Field label="Account number">
          <input className={`${inputCls} font-mono`} inputMode="numeric" autoComplete="off" value={account} onChange={(e) => setAccount(e.target.value.replace(/\s/g, ''))} />
        </Field>
        <Field label="Account number again">
          <input className={`${inputCls} font-mono`} inputMode="numeric" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/\s/g, ''))} onPaste={(e) => e.preventDefault()} />
        </Field>
        {mismatch && <p className="text-sm text-rose-600">The two account numbers are different.</p>}
        <Field label="IFSC">
          <input className={`${inputCls} font-mono uppercase tracking-wider`} maxLength={11} value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="HDFC0001234" />
        </Field>
        <p className="text-xs text-slate-500">We keep only the IFSC, the last 4 digits and the name the bank returns, never the full account number.</p>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <Submit busy={busy} disabled={ifsc.length !== 11 || account.length < 6 || account !== confirm}>Verify account</Submit>
      </form>
    </Row>
  );
}
