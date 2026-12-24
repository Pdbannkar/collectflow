'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageCircle, Phone, RefreshCw } from 'lucide-react';
import { api } from '@/lib/auth';

type Status = 'NEW' | 'CONTACTED' | 'CLOSED';

interface Enquiry {
  id: string;
  phone: string;
  profileName: string | null;
  name: string | null;
  interest: string | null;
  summary: string | null;
  status: Status;
  needsHuman: boolean;
  lastMessageAt: string;
  messages: { id: string; fromCustomer: boolean; text: string; createdAt: string }[];
}

const TABS: { key: Status | ''; label: string }[] = [
  { key: 'NEW', label: 'New' },
  { key: 'CONTACTED', label: 'Contacted' },
  { key: 'CLOSED', label: 'Closed' },
  { key: '', label: 'All' },
];

const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** People who messaged our WhatsApp number, with what the AI assistant learned and said. */
export default function EnquiriesPage() {
  const [tab, setTab] = useState<Status | ''>('NEW');
  const [rows, setRows] = useState<Enquiry[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setRows(null);
    setError('');
    try {
      setRows(await api<Enquiry[]>(`/admin/enquiries${tab ? `?status=${tab}` : ''}`));
    } catch (e: any) {
      setError(e?.message || 'Could not load enquiries.');
      setRows([]);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (id: string, status: Status) => {
    try {
      await api(`/admin/enquiries/${id}`, { method: 'PATCH', json: { status } });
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
            <MessageCircle className="w-6 h-6 text-amber-400" /> Website enquiries
          </h1>
          <p className="text-sm text-slate-400 mt-1">People who messaged us on WhatsApp. The AI assistant replies first; you follow up.</p>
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
        <div className="py-16 text-center text-slate-500 text-sm border border-slate-800 rounded-2xl">No enquiries here.</div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">{r.name || r.profileName || `+${r.phone}`}</span>
                    {r.interest && <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-800 text-slate-200">{r.interest}</span>}
                    {r.needsHuman && <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-500/15 text-rose-300">Needs your reply</span>}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">+{r.phone} · {when(r.lastMessageAt)}</p>
                  {r.summary && <p className="text-sm text-slate-200 mt-2">{r.summary}</p>}
                  <a href={`tel:+${r.phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 mt-2">
                    <Phone className="w-3.5 h-3.5" /> Call
                  </a>
                </div>
                <div className="flex gap-1.5">
                  {r.status === 'NEW' && (
                    <button onClick={() => update(r.id, 'CONTACTED')} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500">
                      Contacted
                    </button>
                  )}
                  {r.status !== 'CLOSED' && (
                    <button onClick={() => update(r.id, 'CLOSED')} className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700">
                      Close
                    </button>
                  )}
                </div>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-400 hover:text-white">Show chat</summary>
                <div className="mt-3 space-y-2">
                  {[...r.messages].reverse().map((m) => (
                    <div key={m.id} className={`max-w-[85%] w-fit px-3 py-2 rounded-xl text-sm whitespace-pre-wrap break-words ${m.fromCustomer ? 'bg-slate-800 text-slate-100' : 'ml-auto bg-emerald-500/15 text-emerald-100'}`}>
                      {m.text}
                      <span className="block text-[10px] text-slate-400 mt-1">{m.fromCustomer ? 'Customer' : 'AI assistant'} · {when(m.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
