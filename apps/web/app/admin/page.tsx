'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Building2, Landmark, Loader2, Lock, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '@/lib/auth';

type Status = 'PENDING' | 'DOCUMENTS_REQUIRED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

interface Biz {
  id: string;
  name: string;
  category: string;
  businessType?: string | null;
  city: string;
  state: string;
  phone: string;
  email: string;
  gstin?: string | null;
  panLast4?: string;
  status: Status;
  rejectionReason?: string | null;
  payuChildKeySet: boolean;
  createdAt: string;
  owner: { name: string | null; phone: string };
  _count: { mandates: number };
  kyc: {
    pan?: { verified: boolean; nameOnPan?: string; aadhaarLinked?: boolean };
    gst?: { verified: boolean; legalName?: string; tradeName?: string };
    details?: { udyam?: string };
    bank?: { verified: boolean; ifsc: string; last4: string; nameAtBank?: string; match: 'BUSINESS' | 'PAN' };
    bankRejected?: { ifsc: string; last4: string; nameAtBank?: string };
    review?: { needed: boolean; reason: string };
    unlocked?: string[];
  };
}

const TABS: { key: Status | ''; label: string }[] = [
  { key: 'UNDER_REVIEW', label: 'Waiting for approval' },
  { key: 'PENDING', label: 'Sign-up not finished' },
  { key: 'DOCUMENTS_REQUIRED', label: 'Changing details' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: '', label: 'All' },
];

const TONE: Record<Status, string> = {
  PENDING: 'bg-slate-700 text-slate-300',
  DOCUMENTS_REQUIRED: 'bg-amber-500/15 text-amber-300',
  UNDER_REVIEW: 'bg-sky-500/15 text-sky-300',
  APPROVED: 'bg-emerald-500/15 text-emerald-300',
  REJECTED: 'bg-rose-500/15 text-rose-300',
  SUSPENDED: 'bg-rose-500/15 text-rose-300',
};

const LABEL: Record<Status, string> = {
  PENDING: 'Sign-up not finished',
  DOCUMENTS_REQUIRED: 'Changing details',
  UNDER_REVIEW: 'Waiting for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
};

const TYPE: Record<string, string> = {
  PROPRIETORSHIP: 'Proprietorship', INDIVIDUAL: 'Individual', PARTNERSHIP: 'Partnership', LLP: 'LLP', COMPANY: 'Company', TRUST: 'Trust / Society', OTHER: 'Other',
};

/** Businesses that finished sign-up, for approval once PayU has verified them. */
export default function AdminBusinessesPage() {
  const [tab, setTab] = useState<Status | ''>('UNDER_REVIEW');
  const [rows, setRows] = useState<Biz[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setRows(null);
    setError('');
    try {
      setRows(await api<Biz[]>(`/admin/businesses${tab ? `?status=${tab}` : ''}`));
    } catch (e: any) {
      setError(e?.message || 'Could not load businesses.');
      setRows([]);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, path: string, json: unknown) => {
    setError('');
    try {
      await api(`/admin/businesses/${id}/${path}`, { method: 'POST', json });
      load();
    } catch (e: any) {
      setError(e?.message || 'Could not update.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Building2 className="w-6 h-6 text-sky-400" /> Business approvals
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Approve a business after PayU has verified it. Until then its AutoPay is capped at ₹10 a mandate and ₹100 in total, and nothing is settled to it.
          </p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 hover:bg-slate-700">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key || 'all'}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === t.key ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-rose-300 bg-rose-500/10 rounded-xl px-4 py-3">{error}</p>}
      {rows === null && <Loader2 className="w-6 h-6 text-slate-500 animate-spin" />}
      {rows?.length === 0 && !error && <p className="text-sm text-slate-500">No businesses here.</p>}

      <div className="space-y-4">
        {rows?.map((b) => (
          <Card key={b.id} b={b} act={act} />
        ))}
      </div>
    </div>
  );
}

function Check({ ok, warn, icon, label, children }: { ok: boolean; warn?: boolean; icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
          {icon} {label}
        </span>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${ok ? (warn ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300') : 'bg-slate-800 text-slate-400'}`}>
          {ok ? (warn ? 'Check' : 'Verified') : 'Not done'}
        </span>
      </div>
      <div className="text-xs text-slate-400 space-y-0.5">{children}</div>
    </div>
  );
}

function Card({ b, act }: { b: Biz; act: (id: string, path: string, json: unknown) => void }) {
  const [childKey, setChildKey] = useState('');
  const [reason, setReason] = useState('');
  const [unlock, setUnlock] = useState('bank');
  const k = b.kyc ?? {};
  const canApprove = !!k.pan?.verified && !!k.bank?.verified && b.status !== 'APPROVED';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">{b.name}</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {TYPE[b.businessType ?? ''] ?? 'Type not set'} · {b.category} · {b.city}, {b.state}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Owner {b.owner?.name ?? '—'} · {b.owner?.phone} · {b.email} · joined {new Date(b.createdAt).toLocaleDateString('en-IN')} · {b._count.mandates} mandates
          </p>
        </div>
        <span className={`text-xs font-bold px-2.5 py-1 rounded-lg ${TONE[b.status]}`}>{LABEL[b.status]}</span>
      </div>

      {k.review?.needed && (
        <p className="text-xs text-amber-300 bg-amber-500/10 rounded-lg px-3 py-2 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" /> {k.review.reason}
        </p>
      )}
      {b.rejectionReason && b.status === 'REJECTED' && <p className="text-xs text-rose-300">Rejected: {b.rejectionReason}</p>}

      <div className="grid sm:grid-cols-3 gap-3">
        <Check ok={!!k.pan?.verified} icon={<ShieldCheck className="w-3.5 h-3.5" />} label="PAN">
          {b.panLast4 && <p>••••••{b.panLast4}</p>}
          {k.pan?.nameOnPan && <p>Name on PAN: {k.pan.nameOnPan}</p>}
          {k.pan?.aadhaarLinked === false && <p className="text-amber-300">Not linked to Aadhaar</p>}
        </Check>
        <Check ok={!!k.gst?.verified || !!k.details?.udyam || !!b.gstin} warn={!k.gst?.verified} icon={<BadgeCheck className="w-3.5 h-3.5" />} label="GST / Udyam">
          {b.gstin && <p>GSTIN {b.gstin}{k.gst?.verified ? ' (verified)' : ' (not checked)'}</p>}
          {k.gst?.legalName && <p>{k.gst.legalName}</p>}
          {k.details?.udyam && <p>{k.details.udyam} (not checked)</p>}
          {!b.gstin && !k.details?.udyam && <p>None given</p>}
        </Check>
        <Check ok={!!k.bank?.verified} warn={k.bank?.match === 'PAN'} icon={<Landmark className="w-3.5 h-3.5" />} label="Bank account">
          {k.bank && (
            <>
              <p>{k.bank.ifsc} · ••••{k.bank.last4}</p>
              <p>Name at bank: {k.bank.nameAtBank ?? '—'}</p>
              <p>{k.bank.match === 'PAN' ? 'Matches the PAN, not the business name' : 'Matches the business name'}</p>
            </>
          )}
          {!k.bank && k.bankRejected && <p className="text-rose-300">Rejected: {k.bankRejected.nameAtBank ?? 'name'} did not match</p>}
        </Check>
      </div>

      {(k.unlocked?.length ?? 0) > 0 && (
        <p className="text-xs text-slate-400 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5" /> Unlocked for one change: {k.unlocked!.join(', ')}
        </p>
      )}

      <div className="grid lg:grid-cols-3 gap-3 pt-1">
        <form
          onSubmit={(e) => { e.preventDefault(); act(b.id, 'approve', { payuChildKey: childKey || undefined }); }}
          className="flex gap-2"
        >
          <input
            value={childKey}
            onChange={(e) => setChildKey(e.target.value)}
            placeholder={b.payuChildKeySet ? 'PayU child key saved' : 'PayU child merchant key'}
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500"
          />
          <button disabled={!canApprove} className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold disabled:opacity-30 whitespace-nowrap">
            Approve
          </button>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); if (reason.trim()) act(b.id, 'reject', { reason }); }} className="flex gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for rejecting"
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500"
          />
          <button disabled={!reason.trim() || b.status === 'REJECTED'} className="px-3 py-2 rounded-lg bg-rose-500/80 text-white text-xs font-bold disabled:opacity-30 inline-flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" /> Reject
          </button>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); act(b.id, 'unlock', { field: unlock }); }} className="flex gap-2">
          <select value={unlock} onChange={(e) => setUnlock(e.target.value)} className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white">
            <option value="bank">Bank account</option>
            <option value="pan">PAN</option>
            <option value="gst">GST</option>
            <option value="details">Udyam / GST numbers</option>
          </select>
          <button className="px-3 py-2 rounded-lg bg-slate-700 text-white text-xs font-bold whitespace-nowrap inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" /> Unlock
          </button>
        </form>
      </div>
      <p className="text-[11px] text-slate-500">Unlock only when the owner asked support by email. Unlocking the PAN or bank account pauses approval until they verify again.</p>
    </div>
  );
}
