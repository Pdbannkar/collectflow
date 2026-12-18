'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft, ArrowUpRight, Calendar, HelpCircle, MessageCircle, Plus, ShieldCheck, Wallet, CreditCard, Smartphone,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { formatCurrency, cn } from '@/lib/utils';
import { COMPANY } from '@/lib/company';
import { Sheet } from './ui';

export function WalletView() {
  const { walletBalance, walletTxns, addWalletMoney } = useStore();
  const [amount, setAmount] = useState('490');
  const [mode, setMode] = useState<'UPI' | 'Card'>('UPI');
  const [busy, setBusy] = useState(false);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.round((Number(amount) || 0) * 100) / 100;
    if (num <= 0 || busy) return;
    setBusy(true);
    try {
      await addWalletMoney(num, mode);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-[#6C3CE9] to-[#4C1D95] text-white p-5 flex items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold text-white/75 uppercase tracking-wider">Available Wallet Balance</span>
          <div className="text-3xl font-extrabold mt-1 tabular-nums">{formatCurrency(walletBalance ?? 0)}</div>
          <p className="text-xs text-white/80 mt-1">Used for ₹49 customer credit checks (deducted only on result).</p>
        </div>
        <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center flex-shrink-0">
          <Wallet className="w-6 h-6" />
        </div>
      </div>

      <form onSubmit={handleTopup} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">Add Money to Wallet</h4>
          <div className="flex gap-1.5">
            {(['UPI', 'Card'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border',
                  mode === m ? 'bg-brand-50 border-[#6C3CE9] text-[#6C3CE9]' : 'bg-white border-slate-200 text-slate-600',
                )}
              >
                {m === 'UPI' ? <Smartphone className="w-3.5 h-3.5" /> : <CreditCard className="w-3.5 h-3.5" />}
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[100, 490, 1000, 2500].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setAmount(String(v))}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-bold border tabular-nums',
                Number(amount) === v ? 'bg-[#6C3CE9] border-[#6C3CE9] text-white' : 'bg-slate-50 border-slate-200 text-slate-700',
              )}
            >
              + ₹{v.toLocaleString('en-IN')}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <div className="flex-1 flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-[#6C3CE9]">
            <span className="px-3 flex items-center bg-slate-50 text-slate-600 font-bold border-r border-slate-200">₹</span>
            <input
              type="number"
              min={1}
              className="w-full px-3 py-2.5 text-sm font-bold tabular-nums focus:outline-none"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={busy || Number(amount) <= 0}
            className="px-4 py-2.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> {busy ? 'Adding…' : 'Add Money'}
          </button>
        </div>
      </form>

      <div className="space-y-2">
        <h4 className="text-sm font-bold text-slate-900">Transaction Ledger</h4>
        {(!walletTxns || walletTxns.length === 0) ? (
          <div className="rounded-2xl border border-slate-200 bg-[#F8F9FB] p-6 text-center text-sm text-slate-500">
            No wallet transactions yet. Add credits to run customer credit checks.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {walletTxns.map((t) => (
              <li key={t.id} className="px-4 py-3 flex items-center gap-3">
                <span className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                  t.type === 'CREDIT' ? 'bg-[#E6F9F0] text-[#0F9D58]' : 'bg-[#FEE2E2] text-[#DC2626]',
                )}>
                  {t.type === 'CREDIT' ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 truncate">{t.reason}</div>
                  <div className="text-xs text-slate-500">
                    {new Date(t.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                    {t.referenceId ? ` · ${t.referenceId}` : ''}
                  </div>
                </div>
                <div className={cn('text-sm font-extrabold tabular-nums', t.type === 'CREDIT' ? 'text-[#0F9D58]' : 'text-[#DC2626]')}>
                  {t.type === 'CREDIT' ? '+' : '−'}{formatCurrency(t.amount)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function WalletSheet() {
  const { closeSheet } = useStore();
  return (
    <Sheet title="Wallet & Credits" subtitle="Add money for instant ₹49 credit report checks" onClose={closeSheet}>
      <WalletView />
    </Sheet>
  );
}

// ─── Settlement Calendar (T+1 payouts & Indian Bank Holidays) ─────────
const PUBLIC_HOLIDAYS_MM_DD = new Set([
  '01-26', // Republic Day
  '05-01', // Labour Day / Maharashtra Day
  '08-15', // Independence Day
  '10-02', // Gandhi Jayanti
  '12-25', // Christmas
]);

export function SettlementCalendarView() {
  const [monthOffset, setMonthOffset] = useState(0);

  const { year, monthIndex, monthLabel, cells } = useMemo(() => {
    const base = new Date();
    const target = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
    const y = target.getFullYear();
    const m = target.getMonth();
    const firstWeekday = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();

    const list: { day: number; type: 'payout' | 'holiday' | 'empty'; label?: string; isToday?: boolean }[] = [];
    for (let i = 0; i < firstWeekday; i++) list.push({ day: 0, type: 'empty' });

    let saturdayCount = 0;
    const todayStr = `${base.getFullYear()}-${base.getMonth()}-${base.getDate()}`;
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(y, m, d);
      const dow = dt.getDay();
      if (dow === 6) saturdayCount++;
      const mmdd = `${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isSecondOrFourthSat = dow === 6 && (saturdayCount === 2 || saturdayCount === 4);
      const isSunday = dow === 0;
      const isPublic = PUBLIC_HOLIDAYS_MM_DD.has(mmdd);
      const isHoliday = isSunday || isSecondOrFourthSat || isPublic;
      list.push({
        day: d,
        type: isHoliday ? 'holiday' : 'payout',
        label: isPublic ? 'Bank Holiday' : isSunday ? 'Sunday' : isSecondOrFourthSat ? '2nd/4th Sat' : 'T+1 Payout',
        isToday: `${y}-${m}-${d}` === todayStr,
      });
    }

    return {
      year: y,
      monthIndex: m,
      monthLabel: target.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      cells: list,
    };
  }, [monthOffset]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-base font-extrabold text-slate-900">{monthLabel}</h4>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setMonthOffset((o) => o - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50">
            Prev
          </button>
          <button type="button" onClick={() => setMonthOffset(0)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50">
            Today
          </button>
          <button type="button" onClick={() => setMonthOffset((o) => o + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50">
            Next
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400 pb-2">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((c, idx) =>
            c.type === 'empty' ? (
              <div key={`e-${year}-${monthIndex}-${idx}`} className="h-10" />
            ) : (
              <div
                key={`d-${c.day}`}
                title={c.label}
                className={cn(
                  'h-10 rounded-xl flex flex-col items-center justify-center text-xs font-bold tabular-nums border',
                  c.type === 'holiday'
                    ? 'bg-[#FEE2E2]/60 border-rose-200 text-[#DC2626]'
                    : 'bg-[#E6F9F0]/60 border-emerald-200 text-[#0F9D58]',
                  c.isToday && 'ring-2 ring-[#6C3CE9]',
                )}
              >
                <span>{c.day}</span>
              </div>
            ),
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[#E6F9F0] border border-emerald-300" /> Active Settlement Day (T+1 Payout)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[#FEE2E2] border border-rose-300" /> Bank Holiday (Settlement resumes next working day)
        </span>
      </div>
    </div>
  );
}

export function SettlementCalendarSheet() {
  const { closeSheet } = useStore();
  return (
    <Sheet title="Settlement Calendar" subtitle="View active payout days and banking holidays" onClose={closeSheet}>
      <SettlementCalendarView />
    </Sheet>
  );
}

export function HelpSheet() {
  const { closeSheet } = useStore();
  const waUrl = `https://wa.me/${COMPANY.phone.replace(/\D/g, '')}?text=${encodeURIComponent('Hi CollectFlow Support, I need assistance with my merchant account.')}`;
  return (
    <Sheet title="Help Centre" subtitle="Guides, settlement rules, and live merchant support" onClose={closeSheet}>
      <div className="space-y-4">
        <div className="space-y-2.5">
          {[
            {
              q: 'When are AutoPay collections settled?',
              a: 'Successful UPI AutoPay and eNACH debits are settled T+1 working banking day directly to your verified settlement account after deducting 1% + 18% GST (1.18%).',
            },
            {
              q: 'Why is eNACH disabled for Daily or Weekly plans?',
              a: 'Under NPCI rules, eNACH supports Monthly and Quarterly mandates. Daily, Weekly, and Bi-Weekly schedules automatically use UPI AutoPay.',
            },
            {
              q: 'When is ₹49 deducted for a credit report?',
              a: 'Your wallet is only charged ₹49 once the customer approves consent via WhatsApp and the bureau score is returned.',
            },
          ].map((item) => (
            <div key={item.q} className="rounded-2xl border border-slate-200 bg-[#F8F9FB] p-4">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#6C3CE9] flex-shrink-0" />
                {item.q}
              </div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>

        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#0F9D58] hover:bg-emerald-700 text-white text-sm font-bold"
        >
          <MessageCircle className="w-4 h-4" /> Chat on WhatsApp Support
        </a>
        <p className="text-center text-xs text-slate-500">
          Or email us at <a href={`mailto:${COMPANY.email}`} className="text-[#6C3CE9] font-semibold underline">{COMPANY.email}</a>
        </p>
      </div>
    </Sheet>
  );
}
