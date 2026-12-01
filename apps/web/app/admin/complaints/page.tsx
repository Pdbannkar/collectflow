'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Phone, RefreshCw } from 'lucide-react';
import { api } from '@/lib/auth';

type Status = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

interface Report {
  id: string;
  reason: string;
  message: string | null;
  contactPhone: string | null;
  status: Status;
  adminNote: string | null;
  createdAt: string;
  business: { id: string; name: string; phone: string };
  statusLink: { planId: string; customer: { id: string; fullName: string; phone: string }; plan: { name: string } };
}

const TABS: { key: Status | ''; label: string }[] = [
  { key: 'OPEN', label: 'Open' },
  { key: 'IN_PROGRESS', label: 'In progress' },
  { key: 'RESOLVED', label: 'Resolved' },
  { key: '', label: 'All' },
];

const TONE: Record<Status, string> = {
  OPEN: 'bg-rose-500/15 text-rose-300',
  IN_PROGRESS: 'bg-amber-500/15 text-amber-300',
  RESOLVED: 'bg-emerald-500/15 text-emerald-300',
  CLOSED: 'bg-slate-700 text-slate-300',
};

/** Complaints customers raised with the "Report" button on their payment status page. */
export default function ComplaintsPage() {
  const [tab, setTab] = useState<Status | ''>('OPEN');
  const [rows, setRows] = useState<Report[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setRows(null);
    setError('');
    try {
      setRows(await api<Report[]>(`/admin/status-reports${tab ? `?status=${tab}` : ''}`));
    } catch (e: any) {
      setError(e?.message || 'Could not load complaints.');
      setRows([]);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (id: string, status: Status) => {
    try {
      await api(`/admin/status-reports/${id}`, { method: 'PATCH', json: { status } });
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
            <AlertTriangle className="w-6 h-6 text-amber-400" /> Customer complaints
          </h1>
          <p className="text-sm text-slate-400 mt-1">Raised by customers with the Report button on their payment status page.</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 hover:bg-slate-700">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="flex gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.label}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold ${tab === t.key ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-rose-400">{error}</p>}

      {rows === null ? (
        <div className="py-16 text-center text-slate-500"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></div>
      ) : rows.length === 0 ? (
        <div className="py-16 text-center text-slate-500 text-sm border border-slate-800 rounded-2xl">No complaints here.</div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${TONE[r.status]}`}>{r.status.replace('_', ' ')}</span>
                    <span className="font-bold text-white">{r.reason}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {new Date(r.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} ·{' '}
                    {r.statusLink.customer.fullName} (+91 {r.statusLink.customer.phone}) · {r.statusLink.plan.name} · Business: {r.business.name} (+91 {r.business.phone})
                  </p>
                  {r.message && <p className="text-sm text-slate-200 mt-2 whitespace-pre-wrap">{r.message}</p>}
                  {r.contactPhone && (
                    <a href={`tel:+91${r.contactPhone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 mt-2">
                      <Phone className="w-3.5 h-3.5" /> Call back +91 {r.contactPhone}
                    </a>
                  )}
                </div>
                <div className="flex gap-1.5">
                  {r.status === 'OPEN' && (
                    <button onClick={() => update(r.id, 'IN_PROGRESS')} className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700">
                      Start
                    </button>
                  )}
                  {(r.status === 'OPEN' || r.status === 'IN_PROGRESS') && (
                    <button onClick={() => update(r.id, 'RESOLVED')} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500">
                      Resolved
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
