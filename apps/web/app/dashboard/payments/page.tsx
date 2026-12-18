'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2, Clock, Download, Landmark, Plus, Receipt, Search, Send, XCircle,
} from 'lucide-react';
import { useStore, shortDate } from '@/lib/store';
import { formatCurrency, cn } from '@/lib/utils';
import { Card, EmptyState, PageHeader, Pills } from '@/components/ui';

type TopTab = 'PAYMENTS' | 'SETTLEMENTS';
type ModeFilter = 'ALL' | 'UPI_AUTOPAY' | 'ENACH' | 'MANUAL';

export default function CollectionsPage() {
  const { payments, plans, settlements, customerById, openSheet, remind, showToast } = useStore();
  const [tab, setTab] = useState<TopTab>('PAYMENTS');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('ALL');
  const [q, setQ] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const term = q.trim().toLowerCase();

  const shownPayments = useMemo(() => {
    return payments.filter((p) => {
      if (modeFilter === 'UPI_AUTOPAY' && p.method !== 'UPI AutoPay') return false;
      if (modeFilter === 'ENACH' && p.method !== 'eNACH') return false;
      if (modeFilter === 'MANUAL' && (p.method === 'UPI AutoPay' || p.method === 'eNACH')) return false;
      const ymd = p.date.slice(0, 10);
      if (fromDate && ymd < fromDate) return false;
      if (toDate && ymd > toDate) return false;
      if (!term) return true;
      const c = customerById(p.customerId);
      return (
        (c?.name ?? '').toLowerCase().includes(term) ||
        (c?.phone ?? '').includes(term) ||
        (p.ref ?? '').toLowerCase().includes(term)
      );
    });
  }, [payments, modeFilter, fromDate, toDate, term, customerById]);

  const summary = useMemo(() => {
    const ok = shownPayments.filter((p) => p.status === 'SUCCESS');
    return {
      collected: ok.reduce((s, p) => s + p.amount, 0),
      count: shownPayments.length,
    };
  }, [shownPayments]);

  const shownSettlements = useMemo(() => {
    const list = settlements ?? [];
    return list.filter((s) => {
      const ymd = s.settledAt.slice(0, 10);
      if (fromDate && ymd < fromDate) return false;
      if (toDate && ymd > toDate) return false;
      if (!term) return true;
      return s.utrNumber.toLowerCase().includes(term);
    });
  }, [settlements, fromDate, toDate, term]);

  const exportCsv = () => {
    if (tab === 'PAYMENTS') {
      const rows = [['Customer', 'Mobile', 'Plan', 'Scheduled Date', 'Collected Date', 'Amount', 'Mode', 'Status', 'UTR / Ref']];
      shownPayments.forEach((p) => {
        const c = customerById(p.customerId);
        rows.push([
          c?.name ?? '',
          c?.phone ?? '',
          plans.find((x) => x.id === p.planId)?.name ?? 'One-time',
          p.dueDate ?? '',
          p.date.slice(0, 10),
          String(p.amount),
          p.method,
          p.status,
          p.ref ?? '',
        ]);
      });
      downloadCsv(`collections-payments-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    } else {
      const rows = [['Settled Date', 'Gross Amount', 'Platform Fee', 'Net Payout', 'UTR Number', 'Status']];
      shownSettlements.forEach((s) => {
        rows.push([s.settledAt.slice(0, 10), String(s.grossAmount), String(s.platformFee), String(s.netAmount), s.utrNumber, s.status]);
      });
      downloadCsv(`collections-settlements-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Collections"
        subtitle="Transaction-level payment logs and bank settlement history."
        action={
          <button
            onClick={() => openSheet({ type: 'collect' })}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-sm"
          >
            <Plus className="w-4 h-4" /> Record payment
          </button>
        }
      />

      {/* Top Segmented Tabs: Payments | Settlements */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 max-w-sm">
        <button
          type="button"
          onClick={() => setTab('PAYMENTS')}
          className={cn(
            'py-2.5 rounded-xl text-sm font-bold transition-all',
            tab === 'PAYMENTS' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Payments
        </button>
        <button
          type="button"
          onClick={() => setTab('SETTLEMENTS')}
          className={cn(
            'py-2.5 rounded-xl text-sm font-bold transition-all',
            tab === 'SETTLEMENTS' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Settlements
        </button>
      </div>

      {/* Search & Export Bar */}
      <div className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3.5 focus-within:border-[#6C3CE9] focus-within:ring-2 focus-within:ring-brand-100">
          <Search className="w-5 h-5 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tab === 'PAYMENTS' ? 'Customer name, mobile or UTR' : 'Search settlement UTR'}
            className="w-full py-3 text-sm sm:text-base focus:outline-none bg-transparent"
          />
        </div>
        <button
          type="button"
          onClick={exportCsv}
          title="Download CSV"
          className="px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center"
        >
          <Download className="w-5 h-5" />
        </button>
      </div>

      {/* Filter Pills + Collected Date Range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {tab === 'PAYMENTS' && (
          <Pills
            value={modeFilter}
            onChange={setModeFilter}
            options={[
              { value: 'ALL', label: 'All modes' },
              { value: 'UPI_AUTOPAY', label: 'UPI Autopay' },
              { value: 'ENACH', label: 'eNACH' },
              { value: 'MANUAL', label: 'Manual' },
            ]}
          />
        )}
        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            aria-label="Collected from date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold"
          />
          <span className="text-slate-400 font-bold">to</span>
          <input
            type="date"
            aria-label="Collected to date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold"
          />
        </div>
      </div>

      {tab === 'PAYMENTS' ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4 flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">Collected</span>
              <span className="text-lg sm:text-xl font-extrabold text-[#0F9D58] tabular-nums">{formatCurrency(summary.collected)}</span>
            </Card>
            <Card className="p-4 flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">Total transactions</span>
              <span className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums">{summary.count}</span>
            </Card>
          </div>

          <Card className="overflow-hidden">
            {shownPayments.length === 0 ? (
              <EmptyState icon={<Receipt className="w-6 h-6" />} title="No payments found" text="Transactions matching your filters will appear here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {shownPayments.map((p) => {
                  const c = customerById(p.customerId);
                  return (
                    <li key={p.id} className="flex items-center gap-3 px-4 sm:px-5 py-4">
                      <span className={cn(
                        'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0',
                        p.status === 'SUCCESS'
                          ? 'bg-[#E6F9F0] text-[#0F9D58]'
                          : p.status === 'FAILED'
                            ? 'bg-[#FEE2E2] text-[#DC2626]'
                            : 'bg-[#FEF3C7] text-[#D97706]',
                      )}>
                        {p.status === 'SUCCESS' ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : p.status === 'FAILED' ? (
                          <XCircle className="w-5 h-5" />
                        ) : (
                          <Clock className="w-5 h-5" />
                        )}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 truncate">{c?.name ?? 'Unknown Customer'}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                          {p.dueDate && <span>Scheduled: {shortDate(p.dueDate)}</span>}
                          <span>Collected: {shortDate(p.date)}</span>
                          <span>· {p.method}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          {p.ref ? `UTR: ${p.ref}` : p.reason ? p.reason : 'UTR: Pending'}
                        </div>
                      </div>

                      <div className="text-right space-y-1 flex-shrink-0">
                        <div className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums">{formatCurrency(p.amount)}</div>
                        {p.status === 'SUCCESS' ? (
                          <button
                            type="button"
                            onClick={() => showToast(`Receipt sent to ${c?.name} on WhatsApp.`)}
                            className="text-xs font-bold text-[#6C3CE9] hover:underline"
                          >
                            Send receipt
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => remind(p.customerId)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#DC2626] hover:underline"
                          >
                            <Send className="w-3 h-3" /> Remind
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : (
        <Card className="overflow-hidden">
          {shownSettlements.length === 0 ? (
            <EmptyState
              icon={<Landmark className="w-6 h-6" />}
              title="No settlements yet"
              text="Settled bank payouts with gross amount, 1% + GST platform fee, and UTR numbers will appear here."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {shownSettlements.map((s) => (
                <li key={s.id} className="px-4 sm:px-5 py-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-full bg-[#E6F9F0] text-[#0F9D58] flex items-center justify-center flex-shrink-0">
                      <Landmark className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">
                        Bank Payout · {shortDate(s.settledAt)}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        UTR: {s.utrNumber}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Gross {formatCurrency(s.grossAmount)} · Fee (1.18%) −{formatCurrency(s.platformFee)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right ml-auto">
                    <div className="text-base font-extrabold text-[#0F9D58] tabular-nums">{formatCurrency(s.netAmount)}</div>
                    <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E6F9F0] text-[#0F9D58]">
                      {s.status === 'SETTLED' ? 'Settled' : 'Processing'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
}
