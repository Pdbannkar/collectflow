'use client';

import React, { useState } from 'react';
import { MessageCircle, Wallet, X } from 'lucide-react';
import { useStore, CREDIT_REPORT_COST } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';

export function CreditScoreGauge({ score = 760 }: { score?: number }) {
  const clamped = Math.max(300, Math.min(900, score));
  const pct = (clamped - 300) / 600;
  const angle = -90 + pct * 180;
  return (
    <div className="flex flex-col items-center py-2">
      <svg viewBox="0 0 220 128" className="w-52 h-32">
        <defs>
          <linearGradient id="cfCreditGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#DC2626" />
            <stop offset="50%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
        </defs>
        <path d="M 24 108 A 86 86 0 0 1 196 108" fill="none" stroke="#E2E8F0" strokeWidth="14" strokeLinecap="round" />
        <path d="M 24 108 A 86 86 0 0 1 196 108" fill="none" stroke="url(#cfCreditGrad)" strokeWidth="14" strokeLinecap="round" />
        <g transform={`translate(110,108) rotate(${angle})`}>
          <line x1="0" y1="0" x2="0" y2="-66" stroke="#0F1E3D" strokeWidth="4" strokeLinecap="round" />
          <circle cx="0" cy="0" r="7" fill="#0b7f8f" stroke="#FFFFFF" strokeWidth="3" />
        </g>
        <text x="18" y="124" fontSize="11" fontWeight="700" fill="#64748B">300</text>
        <text x="184" y="124" fontSize="11" fontWeight="700" fill="#64748B">900</text>
      </svg>
      <div className="-mt-3 text-center">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Bureau Score Range</span>
      </div>
    </div>
  );
}

export function CreditCheckModal({
  phone,
  name,
  onClose,
}: {
  phone: string;
  name?: string;
  onClose: () => void;
}) {
  const { walletBalance, requestCreditReport, completeCreditReport, openSheet, live } = useStore();
  const [busy, setBusy] = useState(false);
  const [insufficientOpen, setInsufficientOpen] = useState(false);
  const [requestedId, setRequestedId] = useState<string | null>(null);
  const bal = walletBalance ?? 0;

  const handleCheckScore = async () => {
    if (bal < CREDIT_REPORT_COST) {
      setInsufficientOpen(true);
      return;
    }
    setBusy(true);
    try {
      const rep = await requestCreditReport(phone, name);
      if (rep) setRequestedId(rep.id);
    } finally {
      setBusy(false);
    }
  };

  if (insufficientOpen) {
    return (
      <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm" onClick={onClose}>
        <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <Wallet className="w-6 h-6" />
            </div>
            <button onClick={onClose} aria-label="Close" className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div>
            <h3 className="text-xl font-extrabold text-slate-900">Insufficient Wallet Balance</h3>
            <p className="text-sm text-slate-600 mt-1">
              A credit check costs <strong className="text-slate-900">₹{CREDIT_REPORT_COST}</strong>, and your current wallet balance is{' '}
              <strong className="text-rose-600 tabular-nums">{formatCurrency(bal)}</strong>.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">1</span>
              <span className="text-slate-700">Go to your wallet and add credits (₹49 or more).</span>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">2</span>
              <span className="text-slate-700">Return to the current flow and complete the credit check.</span>
            </div>
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                openSheet({ type: 'wallet' });
              }}
              className="flex-1 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold shadow-md"
            >
              Go To Wallet
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">Check Credit Report</h3>
            <p className="text-xs text-slate-500 mt-0.5">+91 {phone}{name ? ` · ${name}` : ''}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <CreditScoreGauge />

        <div className="rounded-2xl bg-brand-50/70 border border-brand-100 p-4 text-sm text-slate-700 leading-relaxed">
          Customer approves on WhatsApp, and <strong className="text-brand-700">₹{CREDIT_REPORT_COST}</strong> is deducted from your wallet{' '}
          <strong className="text-slate-900">only once the result is in</strong>.
        </div>

        {requestedId ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
              <MessageCircle className="w-4 h-4 flex-shrink-0" />
              WhatsApp consent sent to +91 {phone}. Waiting for customer approval.
            </div>
            <div className="flex gap-2">
              {!live && (
                <button
                  type="button"
                  onClick={async () => {
                    await completeCreditReport(requestedId);
                    onClose();
                  }}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  Simulate Customer Approval
                </button>
              )}
              <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>Current Wallet Balance</span>
              <span className="font-bold text-slate-900 tabular-nums">{formatCurrency(bal)}</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckScore}
              className="w-full py-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-base font-bold shadow-md disabled:opacity-50"
            >
              {busy ? 'Sending consent request…' : 'Check Score'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
