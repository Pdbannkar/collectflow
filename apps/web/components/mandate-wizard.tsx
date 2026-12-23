'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Building2, Check, CheckCircle2, Copy, Info, Landmark, Lock, MessageCircle,
  Share2, ShieldCheck, Sparkles, Wallet, X, AlertCircle,
} from 'lucide-react';
import {
  useStore, Frequency, PaymentRail, FREQ_LABEL, toISODate, calcFeeBreakdown, isEnachAllowed,
  CREDIT_REPORT_COST,
} from '@/lib/store';
import { formatCurrency, cn } from '@/lib/utils';
import { useKyc } from './business-kyc';
import { BrandIcon } from './brand';

function tomorrowYmd() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toISODate(d);
}

function formatDdMmmYyyy(ymd: string) {
  if (!ymd) return '-';
  const d = new Date(ymd + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** 300-900 credit score arc gauge illustration for Credit Check bottom sheet */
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
            <stop offset="100%" stopColor="#0F9D58" />
          </linearGradient>
        </defs>
        <path
          d="M 24 108 A 86 86 0 0 1 196 108"
          fill="none"
          stroke="#E2E8F0"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 24 108 A 86 86 0 0 1 196 108"
          fill="none"
          stroke="url(#cfCreditGrad)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <g transform={`translate(110,108) rotate(${angle})`}>
          <line x1="0" y1="0" x2="0" y2="-66" stroke="#1E1B4B" strokeWidth="4" strokeLinecap="round" />
          <circle cx="0" cy="0" r="7" fill="#6C3CE9" stroke="#FFFFFF" strokeWidth="3" />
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

/** Check Credit Report Bottom Sheet + Insufficient Wallet Modal */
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
            <div className="w-11 h-11 rounded-2xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center">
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
              <strong className="text-[#DC2626] tabular-nums">{formatCurrency(bal)}</strong>.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F8F9FB] border border-slate-200 p-4 space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#6C3CE9] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">1</span>
              <span className="text-slate-700">Go to your wallet and add credits (₹49 or more).</span>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-[#6C3CE9] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">2</span>
              <span className="text-slate-700">Return to the current flow and complete the credit check.</span>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                openSheet({ type: 'wallet' });
              }}
              className="flex-1 py-3 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-md shadow-brand-600/20"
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
          Customer approves on WhatsApp, and <strong className="text-[#6C3CE9]">₹{CREDIT_REPORT_COST}</strong> is deducted from your wallet{' '}
          <strong className="text-slate-900">only once the result is in</strong>.
        </div>

        {requestedId ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#FEF3C7] text-[#D97706] text-xs font-semibold flex items-center gap-2">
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
                  className="flex-1 py-3 rounded-xl bg-[#0F9D58] hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  Simulate Customer Approval
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700"
              >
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
              className="w-full py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-base font-bold shadow-md shadow-brand-600/20 disabled:opacity-50"
            >
              {busy ? 'Sending consent request…' : 'Check Score'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** PRD Section 4.2: Core 3-Step Create Mandate Link Flow */
export function CreateMandateWizard({
  onClose,
  initialPhone = '',
  initialName = '',
}: {
  onClose: () => void;
  initialPhone?: string;
  initialName?: string;
}) {
  const {
    customers, addCustomer, createMandateLink, creditReports, bankAccount,
    settings, cfg, live,
  } = useStore();
  const { kyc } = useKyc(live);

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1 fields
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [notes, setNotes] = useState('');

  const [frequency, setFrequency] = useState<Frequency>('MONTHLY');
  const [instalmentCount, setInstalmentCount] = useState('12');
  const [amountPerInstalment, setAmountPerInstalment] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [method, setMethod] = useState<PaymentRail>('UPI_AUTOPAY');
  const [firstDate, setFirstDate] = useState(tomorrowYmd);
  const [dateTouched, setDateTouched] = useState(false);
  const [hasPenalty, setHasPenalty] = useState(false);
  const [showPenaltyInfo, setShowPenaltyInfo] = useState(false);
  const [showTotalInfo, setShowTotalInfo] = useState(false);
  const [enachAutoSwitched, setEnachAutoSwitched] = useState(false);

  const [creditSheetOpen, setCreditSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Step 3 created result
  const [createdResult, setCreatedResult] = useState<{ url: string; qrDataUrl: string; whatsappSent?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const cleanPhone = phone.replace(/\D/g, '').slice(0, 10);
  const existingCustomer = cleanPhone.length === 10
    ? customers.find((c) => c.phone.replace(/\D/g, '').slice(-10) === cleanPhone)
    : undefined;

  useEffect(() => {
    if (existingCustomer && !name.trim()) {
      setName(existingCustomer.name);
    }
  }, [existingCustomer, name]);

  const effectiveName = existingCustomer ? existingCustomer.name : name.trim();
  const phoneValid = /^[6-9]\d{9}$/.test(cleanPhone);
  const showPhoneError = phoneTouched && cleanPhone.length > 0 && !phoneValid;

  const countNum = Math.floor(Number(instalmentCount) || 0);
  const amtNum = Math.round((Number(amountPerInstalment) || 0) * 100) / 100;

  const enachAllowed = isEnachAllowed(frequency);
  const handleFrequencyChange = (nextFreq: Frequency) => {
    setFrequency(nextFreq);
    if (!isEnachAllowed(nextFreq) && method === 'ENACH') {
      setMethod('UPI_AUTOPAY');
      setEnachAutoSwitched(true);
    } else if (isEnachAllowed(nextFreq)) {
      setEnachAutoSwitched(false);
    }
  };

  const minUpiError = method === 'UPI_AUTOPAY' && (amountTouched || amountPerInstalment !== '') && amtNum < 3;
  const dateError = dateTouched && !firstDate;
  const cap = kyc?.limits?.perMandate;
  const capError = cap != null && amtNum > cap;

  const fees = useMemo(() => calcFeeBreakdown(amtNum, Math.max(1, countNum)), [amtNum, countNum]);

  const step1Valid =
    effectiveName.length > 0 &&
    phoneValid &&
    countNum >= 1 &&
    amtNum >= (method === 'UPI_AUTOPAY' ? 3 : 1) &&
    !!firstDate &&
    !capError;

  // Existing credit report lookup for inline widget
  const existingReport = useMemo(() => {
    if (!phoneValid) return null;
    return (creditReports ?? []).find((r) => r.customerPhone === cleanPhone) ?? null;
  }, [creditReports, cleanPhone, phoneValid]);

  const settlementBank = useMemo(() => {
    if (kyc?.bank?.verified) {
      return {
        holderName: kyc.bank.nameAtBank || settings.businessName || 'Verified Business',
        maskedAccount: `************${kyc.bank.last4}`,
        ifsc: kyc.bank.ifsc,
      };
    }
    if (bankAccount) return bankAccount;
    return {
      holderName: settings.businessName || 'Your Business Account',
      maskedAccount: '************0000',
      ifsc: 'Verify Bank in Settings',
    };
  }, [kyc, bankAccount, settings.businessName]);

  const submitMandate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const customer = existingCustomer ?? (await addCustomer({ name: effectiveName, phone: cleanPhone }));
      if (!customer) return;
      const res = await createMandateLink({
        customerId: customer.id,
        name: notes.trim() || `${cfg.presets[0]} Mandate`,
        amount: amtNum,
        frequency,
        count: countNum,
        startDate: firstDate,
        method,
        notes: notes.trim() || undefined,
        penalty: hasPenalty,
      });
      if (!res) return;
      const QRCode = await import('qrcode');
      const qrDataUrl = await QRCode.toDataURL(res.approvalUrl, { margin: 2, width: 280, errorCorrectionLevel: 'H' });
      setCreatedResult({ url: res.approvalUrl, qrDataUrl, whatsappSent: res.whatsappSent });
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const shareLink = async () => {
    if (!createdResult) return;
    const msg = `Hi ${effectiveName}, please authorize your ${method === 'ENACH' ? 'eNACH' : 'UPI AutoPay'} mandate of ${formatCurrency(amtNum)} (${FREQ_LABEL[frequency]}) for ${settings.businessName || 'CollectFlow'}: ${createdResult.url}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'Mandate Authorization Link', text: msg, url: createdResult.url });
        return;
      } catch {
        // fallback to WhatsApp if cancelled/unsupported
      }
    }
    window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const copyLink = async () => {
    if (!createdResult) return;
    try {
      await navigator.clipboard.writeText(createdResult.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Mandate Link"
        className="w-full sm:max-w-xl bg-[#F8F9FB] rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[95vh] flex flex-col overflow-hidden"
      >
        {/* Top bar */}
        {step < 3 && (
          <div className="bg-white px-5 py-4 border-b border-slate-200/80 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-3">
              {step === 2 ? (
                <button type="button" onClick={() => setStep(1)} className="p-1.5 -ml-1.5 rounded-xl text-slate-600 hover:bg-slate-100">
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : null}
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  {step === 1 ? 'Create Mandate Link' : 'Review Mandate Details'}
                </h2>
                <p className="text-xs text-slate-500">Step {step} of 3</p>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {step === 1 && (
            <>
              {/* Section A: Customer Details */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-400">Customer Details</h3>

                <label className="block">
                  <span className="block text-sm font-semibold text-slate-700 mb-1.5">Name *</span>
                  <input
                    className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-[#6C3CE9] focus:ring-2 focus:ring-brand-100 focus:outline-none disabled:bg-slate-50"
                    value={existingCustomer ? existingCustomer.name : name}
                    disabled={!!existingCustomer}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter customer full name"
                  />
                  {existingCustomer && <span className="text-xs text-[#0F9D58] font-medium mt-1 block">Existing customer found in your directory</span>}
                </label>

                <div>
                  <span className="block text-sm font-semibold text-slate-700 mb-1.5">Mobile Number *</span>
                  <div className={cn(
                    'flex items-stretch rounded-xl border overflow-hidden focus-within:ring-2',
                    showPhoneError
                      ? 'border-[#DC2626] focus-within:border-[#DC2626] focus-within:ring-rose-100'
                      : 'border-slate-300 focus-within:border-[#6C3CE9] focus-within:ring-brand-100',
                  )}>
                    <span className="px-3.5 flex items-center bg-slate-50 text-slate-700 text-sm font-bold border-r border-slate-200">+91</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      className="w-full px-3.5 py-3 text-sm font-semibold text-slate-900 tabular-nums focus:outline-none"
                      value={cleanPhone}
                      onBlur={() => setPhoneTouched(true)}
                      onChange={(e) => {
                        setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                        if (!phoneTouched && e.target.value.length === 10) setPhoneTouched(true);
                      }}
                      placeholder="10-digit mobile number"
                    />
                  </div>
                  {showPhoneError && (
                    <p className="text-xs font-semibold text-[#DC2626] mt-1.5">Enter a valid Mobile Number.</p>
                  )}
                </div>

                {/* Dynamic Inline Credit Check Widget */}
                <div className="rounded-xl border border-slate-200 bg-[#F8F9FB] p-3.5 flex items-center justify-between gap-3">
                  {!phoneValid ? (
                    <div className="flex items-center gap-2.5 text-xs text-slate-500">
                      <ShieldCheck className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      <span>Enter a mobile number to check their credit report</span>
                    </div>
                  ) : existingReport?.consentStatus === 'COMPLETED' ? (
                    <>
                      <div className="flex items-center gap-2.5">
                        <span className="px-2.5 py-1 rounded-lg bg-[#E6F9F0] text-[#0F9D58] text-xs font-extrabold tabular-nums">
                          Score: {existingReport.score}
                        </span>
                        <span className="text-xs text-slate-600 font-medium">Credit report verified</span>
                      </div>
                      <button type="button" onClick={() => setCreditSheetOpen(true)} className="text-xs font-bold text-[#6C3CE9] hover:underline whitespace-nowrap">
                        Recheck
                      </button>
                    </>
                  ) : existingReport?.consentStatus === 'PENDING_CONSENT' ? (
                    <>
                      <div className="flex items-center gap-2 text-xs text-[#D97706] font-semibold">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>Consent pending on WhatsApp</span>
                      </div>
                      <button type="button" onClick={() => setCreditSheetOpen(true)} className="text-xs font-bold text-[#6C3CE9] hover:underline whitespace-nowrap">
                        View
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-700">No credit report yet — This is recommended</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCreditSheetOpen(true)}
                        className="px-3 py-1.5 rounded-lg bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-xs font-bold whitespace-nowrap flex-shrink-0"
                      >
                        Check Now
                      </button>
                    </>
                  )}
                </div>

                <label className="block">
                  <span className="block text-sm font-semibold text-slate-700 mb-1.5">Notes (Optional)</span>
                  <input
                    className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-[#6C3CE9] focus:ring-2 focus:ring-brand-100 focus:outline-none"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Room 204, Invoice #812, Batch A"
                  />
                </label>
              </div>

              {/* Section B: Mandate Details */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-400">Mandate Details</h3>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-sm font-semibold text-slate-700 mb-1.5">Frequency *</span>
                    <select
                      className="w-full px-3 py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 bg-white focus:border-[#6C3CE9] focus:outline-none"
                      value={frequency}
                      onChange={(e) => handleFrequencyChange(e.target.value as Frequency)}
                    >
                      <option value="MONTHLY">Monthly</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="DAILY">Daily</option>
                      <option value="FORTNIGHTLY">Bi-Weekly</option>
                      <option value="QUARTERLY">Quarterly</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-sm font-semibold text-slate-700 mb-1.5">No. of Instalments *</span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      inputMode="numeric"
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 tabular-nums focus:border-[#6C3CE9] focus:outline-none"
                      value={instalmentCount}
                      onChange={(e) => setInstalmentCount(e.target.value.replace(/\D/g, ''))}
                      placeholder="12"
                    />
                  </label>
                </div>

                <div>
                  <span className="block text-sm font-semibold text-slate-700 mb-1.5">Amount per Instalment *</span>
                  <div className={cn(
                    'flex items-stretch rounded-xl border overflow-hidden focus-within:ring-2',
                    minUpiError || capError
                      ? 'border-[#DC2626] focus-within:border-[#DC2626] focus-within:ring-rose-100'
                      : 'border-slate-300 focus-within:border-[#6C3CE9] focus-within:ring-brand-100',
                  )}>
                    <span className="px-3.5 flex items-center bg-slate-50 text-slate-700 font-bold border-r border-slate-200">₹</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      className="w-full px-3.5 py-3 text-base font-bold text-slate-900 tabular-nums focus:outline-none"
                      value={amountPerInstalment}
                      onBlur={() => setAmountTouched(true)}
                      onChange={(e) => setAmountPerInstalment(e.target.value)}
                      placeholder={cap ? String(cap) : '2500'}
                    />
                  </div>
                  {minUpiError && (
                    <p className="text-xs font-semibold text-[#DC2626] mt-1.5">Minimum amount for UPI Autopay is ₹3.</p>
                  )}
                  {capError && (
                    <p className="text-xs font-semibold text-[#DC2626] mt-1.5">
                      Pre-approval limit: up to ₹{cap} per mandate until KYC is approved.
                    </p>
                  )}
                </div>

                {/* Payment Method Selector */}
                <div>
                  <span className="block text-sm font-semibold text-slate-700 mb-1.5">Payment Method</span>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setMethod('UPI_AUTOPAY');
                        setEnachAutoSwitched(false);
                      }}
                      className={cn(
                        'py-2.5 rounded-lg text-sm font-bold transition-all',
                        method === 'UPI_AUTOPAY' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      UPI Autopay
                    </button>
                    <button
                      type="button"
                      disabled={!enachAllowed}
                      onClick={() => enachAllowed && setMethod('ENACH')}
                      className={cn(
                        'py-2.5 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-1.5',
                        method === 'ENACH' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600',
                        !enachAllowed && 'opacity-45 cursor-not-allowed',
                      )}
                    >
                      {!enachAllowed && <Lock className="w-3.5 h-3.5" />}
                      eNACH
                    </button>
                  </div>
                  {(!enachAllowed || enachAutoSwitched) && (
                    <p className="text-xs text-[#D97706] bg-[#FEF3C7]/70 rounded-xl px-3 py-2 mt-2 font-medium">
                      eNACH is only available for monthly and quarterly frequency. Your payment method has been automatically set to UPI.
                    </p>
                  )}
                </div>

                <div>
                  <span className="block text-sm font-semibold text-slate-700 mb-1.5">First Collection Date *</span>
                  <input
                    type="date"
                    min={toISODate(new Date())}
                    className={cn(
                      'w-full px-3.5 py-3 rounded-xl border text-sm font-semibold text-slate-900 focus:outline-none',
                      dateError ? 'border-[#DC2626]' : 'border-slate-300 focus:border-[#6C3CE9]',
                    )}
                    value={firstDate}
                    onBlur={() => setDateTouched(true)}
                    onChange={(e) => setFirstDate(e.target.value)}
                  />
                  {dateError && <p className="text-xs font-semibold text-[#DC2626] mt-1.5">First collection date is required.</p>}
                </div>

                {/* Late Payment Penalty Toggle */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-semibold text-slate-700">Late Payment Penalty</span>
                    <button
                      type="button"
                      onClick={() => setShowPenaltyInfo((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#6C3CE9]"
                    >
                      <Info className="w-3.5 h-3.5" /> Penalty rules
                    </button>
                  </div>
                  {showPenaltyInfo && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5 mb-2">
                      When enabled, your configured late fee ({formatCurrency(settings.lateFee.amount)} after {settings.graceDays} grace days) is added automatically to overdue instalments.
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                    <button
                      type="button"
                      onClick={() => setHasPenalty(false)}
                      className={cn(
                        'py-2.5 rounded-lg text-sm font-bold transition-all',
                        !hasPenalty ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500',
                      )}
                    >
                      No penalty
                    </button>
                    <button
                      type="button"
                      onClick={() => setHasPenalty(true)}
                      className={cn(
                        'py-2.5 rounded-lg text-sm font-bold transition-all',
                        hasPenalty ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-500',
                      )}
                    >
                      Add penalty
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              {/* Customer Details Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">Customer Details</h3>
                <div className="grid grid-cols-2 gap-y-2.5 text-sm">
                  <span className="text-slate-500">Customer Name</span>
                  <span className="font-bold text-slate-900 text-right">{effectiveName}</span>
                  <span className="text-slate-500">Mobile Number</span>
                  <span className="font-semibold text-slate-900 text-right tabular-nums">+91 {cleanPhone}</span>
                  <span className="text-slate-500">Notes</span>
                  <span className="font-medium text-slate-700 text-right">{notes.trim() || '-'}</span>
                </div>
              </div>

              {/* Mandate Details + Fee & Settlement Breakdown */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">Mandate Details</h3>
                <div className="grid grid-cols-2 gap-y-2.5 text-sm">
                  <span className="text-slate-500">Amount per Instalment</span>
                  <span className="font-bold text-slate-900 text-right tabular-nums">{formatCurrency(amtNum)}</span>
                  <span className="text-slate-500">Method</span>
                  <span className="font-bold text-[#6C3CE9] text-right">{method === 'ENACH' ? 'eNACH' : 'UPI Autopay'}</span>
                  <span className="text-slate-500">Frequency</span>
                  <span className="font-semibold text-slate-900 text-right">{FREQ_LABEL[frequency]}</span>
                  <span className="text-slate-500">First Collection</span>
                  <span className="font-semibold text-slate-900 text-right">{formatDdMmmYyyy(firstDate)}</span>
                  <span className="text-slate-500">No. of Instalments</span>
                  <span className="font-bold text-slate-900 text-right tabular-nums">{countNum}</span>
                </div>

                {/* Highlighted Fee & Settlement Breakdown (PRD Section 5) */}
                <div className="rounded-2xl bg-brand-50/80 border border-brand-200/80 p-4 space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Customer Will Pay</span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatCurrency(fees.grossTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Platform Fee (Inc. GST 1.18%)</span>
                    <span className="font-semibold text-slate-700 tabular-nums">− {formatCurrency(fees.totalFeeIncGst)}</span>
                  </div>
                  <div className="pt-2 border-t border-brand-200 flex justify-between items-center">
                    <span className="font-bold text-slate-900">You Will Receive</span>
                    <span className="text-lg font-extrabold text-[#0F9D58] tabular-nums">{formatCurrency(fees.netSettlement)}</span>
                  </div>
                </div>
              </div>

              {/* Settlement Bank Account Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-[#6C3CE9]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">Settlement Bank Account</h3>
                </div>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <span className="text-slate-500">Account Holder</span>
                  <span className="font-bold text-slate-900 text-right">{settlementBank.holderName}</span>
                  <span className="text-slate-500">Account Number</span>
                  <span className="font-mono font-semibold text-slate-900 text-right tabular-nums">{settlementBank.maskedAccount}</span>
                  <span className="text-slate-500">IFSC Code</span>
                  <span className="font-mono font-semibold text-slate-900 text-right">{settlementBank.ifsc}</span>
                </div>
              </div>
            </>
          )}

          {step === 3 && createdResult && (
            <div className="space-y-4">
              {/* Green Success Banner */}
              <div className="rounded-2xl bg-[#E6F9F0] border border-[#0F9D58]/20 px-4 py-4 flex items-center gap-3 text-[#0F9D58]">
                <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold">Link Created Successfully!</h3>
                  <p className="text-xs font-medium opacity-90">{createdResult.whatsappSent
                      ? `We've sent the approval link to +91 ${cleanPhone} on WhatsApp. They can also scan this QR.`
                      : 'Share this QR or mandate link with your customer.'}</p>
                </div>
              </div>

              {/* Shareable QR Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative">
                      <div className="w-11 h-11 rounded-full bg-[#6C3CE9] text-white font-bold flex items-center justify-center">
                        {effectiveName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                      </div>
                      <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-extrabold">
                        {method === 'ENACH' ? 'eNACH' : 'UPI'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{effectiveName}</div>
                      <div className="text-xs text-slate-500 tabular-nums">+91 {cleanPhone}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-slate-900 tabular-nums">{formatCurrency(amtNum)}</div>
                    <div className="text-[11px] font-semibold text-slate-500">{FREQ_LABEL[frequency]}</div>
                  </div>
                </div>

                <div className="p-6 flex flex-col items-center">
                  <div className="relative p-3 rounded-2xl border-2 border-slate-100 bg-white">
                    <img src={createdResult.qrDataUrl} alt="Mandate QR Code" className="w-52 h-52 rounded-xl" />
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="p-1.5 rounded-xl bg-white shadow-md border border-slate-100">
                        <BrandIcon className="w-8 h-8" />
                      </div>
                    </div>
                  </div>

                  <div className="w-full mt-5 space-y-2.5">
                    <button
                      type="button"
                      onClick={shareLink}
                      className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-md shadow-brand-600/20"
                    >
                      <Share2 className="w-4 h-4" /> Share link
                    </button>
                    <button
                      type="button"
                      onClick={copyLink}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold"
                    >
                      {copied ? <Check className="w-4 h-4 text-[#0F9D58]" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Link copied!' : 'Copy payment link'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 3-Step Explainer ("How you get paid?") */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                <h4 className="text-sm font-extrabold text-slate-900">How you get paid?</h4>
                <div className="space-y-3 text-sm">
                  {[
                    'Share link with customer',
                    'Customer sets up mandate',
                    'Amount credited on due date',
                  ].map((label, idx) => (
                    <div key={label} className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-brand-50 text-[#6C3CE9] text-xs font-extrabold flex items-center justify-center flex-shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-slate-700 font-medium">{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="bg-white border-t border-slate-200/80 px-5 py-4 flex items-center justify-between gap-4 flex-shrink-0">
          {step === 1 && (
            <>
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
                  <span>Payable by Customer</span>
                  <button type="button" onClick={() => setShowTotalInfo((v) => !v)} aria-label="Total payable info">
                    <Info className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                </div>
                <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                  {amtNum > 0 && countNum > 0 ? formatCurrency(fees.grossTotal) : '₹0'}
                </div>
                {showTotalInfo && (
                  <p className="text-[11px] text-slate-500">{countNum} × {formatCurrency(amtNum)}</p>
                )}
              </div>
              <button
                type="button"
                disabled={!step1Valid}
                onClick={() => setStep(2)}
                className="px-7 py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-md shadow-brand-600/20 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-slate-500">Total Payable</span>
                <span className="text-lg font-extrabold text-slate-900 tabular-nums">{formatCurrency(fees.grossTotal)}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-5 py-3 rounded-xl border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitMandate}
                  className="px-7 py-3 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-md shadow-brand-600/20 disabled:opacity-50"
                >
                  {busy ? 'Creating…' : 'Next'}
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-base font-bold shadow-md shadow-brand-600/20"
            >
              Done
            </button>
          )}
        </div>
      </div>

      {creditSheetOpen && (
        <CreditCheckModal
          phone={cleanPhone}
          name={effectiveName}
          onClose={() => setCreditSheetOpen(false)}
        />
      )}
    </div>
  );
}
