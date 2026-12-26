'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck, Bell, Building2, Calendar, ChevronRight, Download, FileText, Gift, Globe, HelpCircle,
  Info, Landmark, Lock, LogOut, MessageCircle, Plus, RotateCw, Shield, ShieldCheck, Trash2,
  Upload, Users, Wallet, X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useStore, INDUSTRIES, Industry, MAX_ATTEMPTS, NotifyEvent, KycDocItem, shortDate } from '@/lib/store';
import { EVENT_LABEL, EVENT_HELP } from '@/lib/status-view';
import { Card, Field, inputCls } from '@/components/ui';
import { cn, formatCurrency } from '@/lib/utils';
import { BusinessKyc, useKyc } from '@/components/business-kyc';
import { BusinessPageEditor } from '@/components/business-page-editor';
import { useSession } from '@/components/auth-gate';
import { logout } from '@/lib/auth';
import { COMPANY } from '@/lib/company';
import { SettlementCalendarView, WalletView } from '@/components/prd-sheets';

const AUTO_EVENTS: NotifyEvent[] = [
  'PRE_DEBIT_NOTICE', 'PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'RETRY_SCHEDULED', 'PAYMENT_OVERDUE', 'MANDATE_REQUESTED', 'MANDATE_ACTIVE', 'MANDATE_PAUSED', 'MANDATE_CANCELLED',
];

type SettingsView = 'MENU' | 'KYC' | 'PAGE' | 'BANK' | 'WALLET' | 'STAFF' | 'CALENDAR' | 'PREFERENCES';

export default function AccountAndSettingsPage() {
  const router = useRouter();
  const { user, demo } = useSession();
  const {
    settings, updateSettings, loadSample, resetDemo, cfg, live,
    kycDocuments, uploadKycDocument, bankAccount, requestBankChange,
    walletBalance, staffMembers, addStaffMember, removeStaffMember,
    openSheet, showToast,
  } = useStore();
  const { kyc } = useKyc(live);

  const [activeView, setActiveView] = useState<SettingsView>('MENU');
  const [bankChangeModal, setBankChangeModal] = useState(false);
  const [uploadModal, setUploadModal] = useState(false);
  const [staffModal, setStaffModal] = useState(false);

  // Upload doc state
  const [docType, setDocType] = useState<KycDocItem['docType']>('PAN');
  const [docFileName, setDocFileName] = useState('');
  const [docBusy, setDocBusy] = useState(false);

  // Add staff state
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<'ADMIN' | 'AGENT'>('AGENT');
  const [staffBusy, setStaffBusy] = useState(false);

  const businessName = (!demo && user?.business?.name) || settings.businessName || 'My Business';
  const signedPhone = demo ? (settings.businessPhone || '9820011223') : (user?.phone || settings.businessPhone || '');
  const kycApproved = demo ? true : kyc?.status === 'APPROVED';
  const nameLocked = !!kyc?.bank?.verified;

  const settledBank = useMemo(() => {
    if (kyc?.bank?.verified) {
      return {
        holderName: kyc.bank.nameAtBank || businessName,
        maskedAccount: `************${kyc.bank.last4}`,
        ifsc: kyc.bank.ifsc,
        verified: true,
      };
    }
    return bankAccount ?? {
      holderName: businessName,
      maskedAccount: '************0000',
      ifsc: 'Not linked yet',
      verified: false,
    };
  }, [kyc, bankAccount, businessName]);

  const referFriend = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://collectflow.in';
    const msg = `Automate your recurring UPI AutoPay & eNACH collections with CollectFlow at just 1% + GST. Join here: ${shareUrl}/register`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'Refer CollectFlow', text: msg, url: `${shareUrl}/register` });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(msg);
      showToast('Referral message & link copied to clipboard!');
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    }
  };

  const handleBankChangeProceed = async () => {
    await requestBankChange('Merchant initiated settlement bank change request via WhatsApp');
    setBankChangeModal(false);
    const msg = `Hi CollectFlow Support, I want to change the settlement bank account for *${businessName}* (+91 ${signedPhone}). Attaching our Cancelled Cheque / Bank Passbook / Bank Statement belonging to the same KYC entity.`;
    window.open(`https://wa.me/${COMPANY.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleDocUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFileName.trim() || docBusy) return;
    setDocBusy(true);
    try {
      const ok = await uploadKycDocument({
        docType,
        fileName: docFileName.trim(),
        fileUrl: `#doc-${docType.toLowerCase()}-${Date.now()}`,
      });
      if (ok) {
        setDocFileName('');
        setUploadModal(false);
      }
    } finally {
      setDocBusy(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (staffBusy) return;
    setStaffBusy(true);
    try {
      const ok = await addStaffMember({ name: staffName, phone: staffPhone, role: staffRole });
      if (ok) {
        setStaffName('');
        setStaffPhone('');
        setStaffModal(false);
      }
    } finally {
      setStaffBusy(false);
    }
  };

  const signOut = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* PRD 4.6 Account Header */}
      <Card className="p-5 sm:p-6 bg-gradient-to-br from-[#6C3CE9] to-[#4C1D95] text-white border-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-white/75 tabular-nums">
              +91 {signedPhone}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5 truncate">{businessName}</h1>
            <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-xs font-bold">
              {kycApproved ? (
                <>
                  <BadgeCheck className="w-4 h-4 text-emerald-300" /> KYC Approved · Active
                </>
              ) : (
                <>
                  <Shield className="w-4 h-4 text-amber-300" /> {kyc?.status ?? 'Pending Verification'}
                </>
              )}
            </div>
          </div>

          {activeView !== 'MENU' && (
            <button
              type="button"
              onClick={() => setActiveView('MENU')}
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
            >
              ← Back to Menu
            </button>
          )}
        </div>
      </Card>

      {/* Sub-navigation quick pills on desktop/mobile when inspecting a section */}
      {activeView !== 'MENU' && (
        <div className="flex flex-wrap gap-2">
          {([
            ['MENU', 'All Sections'],
            ['KYC', 'Business & KYC'],
            ...(live ? [['PAGE', 'Business Page']] : []),
            ['BANK', 'Bank Account'],
            ['WALLET', 'Wallet'],
            ['STAFF', 'Manage Staff'],
            ['CALENDAR', 'Settlement Calendar'],
            ['PREFERENCES', 'Collection Rules'],
          ] as [SettingsView, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-bold border',
                activeView === id ? 'bg-[#6C3CE9] border-[#6C3CE9] text-white' : 'bg-white border-slate-200 text-slate-700',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {activeView === 'MENU' && (
        <>
          {/* Business Section */}
          <div className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">Business</h2>
            <Card className="divide-y divide-slate-100 overflow-hidden">
              <MenuRow
                icon={<BadgeCheck className="w-5 h-5 text-[#6C3CE9]" />}
                title="Business Details & KYC Documents"
                subtitle={`${(kycDocuments ?? []).length} documents · ${kycApproved ? 'Approved' : 'Verification'}`}
                onClick={() => setActiveView('KYC')}
              />
              {live && (
                <MenuRow
                  icon={<Globe className="w-5 h-5 text-[#6C3CE9]" />}
                  title="Business Page"
                  subtitle="Your public page with services, fees & contact"
                  onClick={() => setActiveView('PAGE')}
                />
              )}
              <MenuRow
                icon={<Landmark className="w-5 h-5 text-[#6C3CE9]" />}
                title="Bank Account"
                subtitle={`${settledBank.maskedAccount} · ${settledBank.ifsc}`}
                onClick={() => setActiveView('BANK')}
              />
              <MenuRow
                icon={<Wallet className="w-5 h-5 text-[#6C3CE9]" />}
                title="Wallet"
                subtitle={`Balance: ${formatCurrency(walletBalance ?? 0)} · Add Money & Ledger`}
                onClick={() => setActiveView('WALLET')}
              />
              <MenuRow
                icon={<Users className="w-5 h-5 text-[#6C3CE9]" />}
                title="Manage Staff"
                subtitle={`${(staffMembers ?? []).length} team member${(staffMembers ?? []).length === 1 ? '' : 's'} (Admin & Agent)`}
                onClick={() => setActiveView('STAFF')}
              />
              <MenuRow
                icon={<Calendar className="w-5 h-5 text-[#6C3CE9]" />}
                title="Settlement Calendar"
                subtitle="View payout dates & bank holidays"
                onClick={() => setActiveView('CALENDAR')}
              />
              <MenuRow
                icon={<RotateCw className="w-5 h-5 text-[#6C3CE9]" />}
                title="Collection & WhatsApp Preferences"
                subtitle="Industry type, late fee & reminder rules"
                onClick={() => setActiveView('PREFERENCES')}
              />
            </Card>
          </div>

          {/* More Section */}
          <div className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">More</h2>
            <Card className="divide-y divide-slate-100 overflow-hidden">
              <MenuLink icon={<Info className="w-5 h-5 text-slate-500" />} title="About CollectFlow" href="/company" />
              <MenuRow icon={<Gift className="w-5 h-5 text-[#6C3CE9]" />} title="Refer a friend" subtitle="Share CollectFlow with fellow businesses" onClick={referFriend} />
              <MenuLink icon={<FileText className="w-5 h-5 text-slate-500" />} title="Terms & Conditions" href="/terms" />
              <MenuLink icon={<ShieldCheck className="w-5 h-5 text-slate-500" />} title="Privacy policy" href="/privacy" />
              <MenuRow icon={<HelpCircle className="w-5 h-5 text-slate-500" />} title="Help centre" onClick={() => openSheet({ type: 'help' })} />
            </Card>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="w-full py-3.5 rounded-2xl border border-rose-200 bg-white hover:bg-rose-50 text-[#DC2626] text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </>
      )}

      {/* 1. Business Details & KYC Documents */}
      {activeView === 'KYC' && (
        <div className="space-y-5">
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">KYC Documents</h3>
                <p className="text-xs text-slate-500">PAN, Udyam &amp; GST registration documents for settlement compliance.</p>
              </div>
              <button
                type="button"
                onClick={() => setUploadModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-xs font-bold"
              >
                <Upload className="w-4 h-4" /> Upload document
              </button>
            </div>

            {(!kycDocuments || kycDocuments.length === 0) ? (
              <p className="text-sm text-slate-500 py-4 text-center">No documents uploaded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {kycDocuments.map((doc) => {
                  const badgeCls =
                    doc.status === 'APPROVED'
                      ? 'bg-[#E6F9F0] text-[#0F9D58]'
                      : doc.status === 'REJECTED'
                        ? 'bg-[#FEE2E2] text-[#DC2626]'
                        : 'bg-[#FEF3C7] text-[#D97706]';
                  return (
                    <li key={doc.id} className="px-4 py-3.5 flex items-center justify-between gap-3 bg-white">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-brand-50 text-[#6C3CE9] flex items-center justify-center flex-shrink-0">
                          <FileText className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{doc.docType}</span>
                            <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', badgeCls)}>{doc.status}</span>
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {doc.fileName} · Uploaded {shortDate(doc.uploadedAt)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => showToast(`Downloading ${doc.fileName}…`)}
                        title="Download document"
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {live && (
            <Section icon={<BadgeCheck className="w-5 h-5 text-[#0F9D58]" />} title="Instant Verification (PAN / GST / Bank)" text="Checked instantly with government and bank records.">
              <BusinessKyc />
            </Section>
          )}
        </div>
      )}

      {/* Public business page */}
      {activeView === 'PAGE' && live && <BusinessPageEditor onSaved={showToast} />}

      {/* 2. Bank Account */}
      {activeView === 'BANK' && (
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Settlement Bank Account</h3>
              <p className="text-xs text-slate-500 mt-0.5">All AutoPay &amp; eNACH payouts are settled here T+1 working day.</p>
            </div>
            <button
              type="button"
              onClick={() => setBankChangeModal(true)}
              className="px-3.5 py-2 rounded-xl border border-[#6C3CE9] text-[#6C3CE9] text-xs font-bold hover:bg-brand-50"
            >
              Change
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#F8F9FB] p-4 grid grid-cols-2 gap-y-3 text-sm">
            <span className="text-slate-500">Account Holder</span>
            <span className="font-bold text-slate-900 text-right">{settledBank.holderName}</span>
            <span className="text-slate-500">Account Number</span>
            <span className="font-mono font-bold text-slate-900 text-right tabular-nums">{settledBank.maskedAccount}</span>
            <span className="text-slate-500">IFSC Code</span>
            <span className="font-mono font-bold text-slate-900 text-right">{settledBank.ifsc}</span>
            <span className="text-slate-500">Verification Status</span>
            <span className="text-right">
              <span className={cn('inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold', settledBank.verified ? 'bg-[#E6F9F0] text-[#0F9D58]' : 'bg-[#FEF3C7] text-[#D97706]')}>
                {settledBank.verified ? 'Verified' : 'Pending'}
              </span>
            </span>
          </div>
        </Card>
      )}

      {/* 3. Wallet */}
      {activeView === 'WALLET' && (
        <Card className="p-5 sm:p-6">
          <WalletView />
        </Card>
      )}

      {/* 4. Manage Staff */}
      {activeView === 'STAFF' && (
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Manage Staff</h3>
              <p className="text-xs text-slate-500">Agents can create mandate links and check reports; only Admins can modify bank or staff.</p>
            </div>
            <button
              type="button"
              onClick={() => setStaffModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Add staff
            </button>
          </div>

          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
            {(staffMembers ?? []).map((st) => (
              <li key={st.id} className="px-4 py-3.5 flex items-center justify-between gap-3 bg-white">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{st.name}</span>
                    <span className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold',
                      st.role === 'ADMIN' ? 'bg-brand-50 text-[#6C3CE9]' : 'bg-slate-100 text-slate-700',
                    )}>
                      {st.role === 'ADMIN' ? 'Admin' : 'Agent'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">+91 {st.phone}</div>
                </div>
                {st.role !== 'ADMIN' && (
                  <button
                    type="button"
                    onClick={() => removeStaffMember(st.id)}
                    title="Remove staff"
                    className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-[#DC2626]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* 5. Settlement Calendar */}
      {activeView === 'CALENDAR' && (
        <Card className="p-5 sm:p-6">
          <SettlementCalendarView />
        </Card>
      )}

      {/* 6. Collection & WhatsApp Preferences */}
      {activeView === 'PREFERENCES' && (
        <div className="space-y-5">
          <Section icon={<Building2 className="w-5 h-5 text-[#6C3CE9]" />} title="Your business" text="CollectFlow changes its words and options to fit your business.">
            <Field label="Business name" hint={nameLocked ? 'Locked after bank verification. Contact CollectFlow support to change it.' : undefined}>
              <input className={cn(inputCls, nameLocked && 'bg-slate-50 text-slate-500')} readOnly={nameLocked} value={settings.businessName} onChange={(e) => updateSettings({ businessName: e.target.value })} />
            </Field>
            <div className="mt-3">
              <Field label="Business mobile number" hint="Shown on your customers' payment status page so they can call or WhatsApp you.">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="10-digit mobile"
                  value={settings.businessPhone ?? ''}
                  onChange={(e) => updateSettings({ businessPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                />
              </Field>
            </div>
            <div className="grid sm:grid-cols-2 gap-2 mt-4">
              {(Object.keys(INDUSTRIES) as Industry[]).map((k) => {
                const ind = INDUSTRIES[k];
                const on = settings.industry === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => updateSettings({ industry: k })}
                    className={cn('text-left p-3.5 rounded-xl border', on ? 'border-[#6C3CE9] bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 hover:bg-slate-50')}
                  >
                    <span className="block text-sm font-bold text-slate-900">{ind.label}</span>
                    <span className="block text-xs text-slate-500 mt-0.5">{ind.hint}</span>
                  </button>
                );
              })}
            </div>
            <div className={cn('flex flex-wrap gap-2 mt-4', live && 'hidden')}>
              <button type="button" onClick={() => loadSample(settings.industry)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Load sample {cfg.label} data
              </button>
              <button type="button" onClick={resetDemo} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-500 hover:bg-slate-50">
                Reset demo
              </button>
            </div>
          </Section>

          <Section icon={<RotateCw className="w-5 h-5 text-[#D97706]" />} title="AutoPay retries & late fee" text={`NPCI rules: 1 attempt + ${MAX_ATTEMPTS - 1} retries in non-peak windows.`}>
            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <Field label="Mark as overdue after" hint="Days after due date.">
                <select className={inputCls} value={settings.graceDays} onChange={(e) => updateSettings({ graceDays: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5, 7].map((n) => (
                    <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Toggle label="Charge a late fee" checked={settings.lateFee.enabled} onChange={(v) => updateSettings({ lateFee: { ...settings.lateFee, enabled: v } })} />
            {settings.lateFee.enabled && (
              <div className="grid grid-cols-2 gap-4 mt-4">
                <Field label="Amount (₹)">
                  <input type="number" min={0} className={inputCls} value={settings.lateFee.amount} onChange={(e) => updateSettings({ lateFee: { ...settings.lateFee, amount: Math.max(0, Number(e.target.value) || 0) } })} />
                </Field>
                <Field label="When late by (days)">
                  <input type="number" min={1} className={inputCls} value={settings.lateFee.afterDays} onChange={(e) => updateSettings({ lateFee: { ...settings.lateFee, afterDays: Math.max(1, Number(e.target.value) || 1) } })} />
                </Field>
              </div>
            )}
          </Section>

          <Section icon={<Bell className="w-5 h-5 text-[#0F9D58]" />} title="WhatsApp messages" text="Automatic alerts sent from CollectFlow WhatsApp.">
            <div className="space-y-2">
              {AUTO_EVENTS.map((e) => (
                <Toggle
                  key={e}
                  label={EVENT_LABEL[e]}
                  hint={EVENT_HELP[e]}
                  checked={settings.notify?.[e] !== false}
                  onChange={(v) => updateSettings({ notify: { ...settings.notify, [e]: v } })}
                />
              ))}
            </div>
          </Section>
        </div>
      )}

      {/* Change Settlement Bank Modal (PRD 4.6) */}
      {bankChangeModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm" onClick={() => setBankChangeModal(false)}>
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div className="w-11 h-11 rounded-2xl bg-brand-50 text-[#6C3CE9] flex items-center justify-center">
                <Landmark className="w-6 h-6" />
              </div>
              <button type="button" onClick={() => setBankChangeModal(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">Change Settlement Bank Account</h3>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                To protect your payouts, share any one of the following documents belonging to the <strong>same KYC entity</strong> via WhatsApp support:
              </p>
              <ul className="mt-3 space-y-1.5 text-sm font-semibold text-slate-800 list-disc list-inside">
                <li>Cancelled cheque</li>
                <li>Bank passbook (front page)</li>
                <li>Bank statement (showing account &amp; IFSC)</li>
              </ul>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setBankChangeModal(false)}
                className="flex-1 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBankChangeProceed}
                className="flex-1 py-3 rounded-xl bg-[#0F9D58] hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" /> Request for Change
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload KYC Document Modal */}
      {uploadModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm" onClick={() => setUploadModal(false)}>
          <form onSubmit={handleDocUpload} className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Upload KYC Document</h3>
              <button type="button" onClick={() => setUploadModal(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <Field label="Document Type">
              <select className={inputCls} value={docType} onChange={(e) => setDocType(e.target.value as KycDocItem['docType'])}>
                <option value="PAN">PAN Card</option>
                <option value="UDYAM">Udyam Certificate</option>
                <option value="GSTIN">GST Certificate</option>
                <option value="BANK_STATEMENT">Cancelled Cheque / Bank Statement</option>
                <option value="OTHER">Other Business Proof</option>
              </select>
            </Field>
            <Field label="Select PDF or Image">
              <input
                type="file"
                accept=".pdf,image/*"
                className={inputCls}
                onChange={(e) => setDocFileName(e.target.files?.[0]?.name || '')}
              />
            </Field>
            <button
              type="submit"
              disabled={!docFileName || docBusy}
              className="w-full py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold disabled:opacity-45"
            >
              {docBusy ? 'Uploading…' : 'Submit Document'}
            </button>
          </form>
        </div>
      )}

      {/* + Add Staff Modal */}
      {staffModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm" onClick={() => setStaffModal(false)}>
          <form onSubmit={handleAddStaff} className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Add Staff Member</h3>
              <button type="button" onClick={() => setStaffModal(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <Field label="Full Name">
              <input className={inputCls} required value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="e.g. Amit Kulkarni" />
            </Field>
            <Field label="Mobile Number">
              <input className={inputCls} required inputMode="numeric" maxLength={10} value={staffPhone} onChange={(e) => setStaffPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile" />
            </Field>
            <Field label="Role">
              <div className="grid grid-cols-2 gap-2">
                {([
                  ['AGENT', 'Agent', 'Create mandates & check reports'],
                  ['ADMIN', 'Admin', 'Full access incl. bank & staff'],
                ] as const).map(([r, label, desc]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setStaffRole(r)}
                    className={cn('p-3 rounded-xl border text-left', staffRole === r ? 'border-[#6C3CE9] bg-brand-50' : 'border-slate-200')}
                  >
                    <span className="block text-sm font-bold text-slate-900">{label}</span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">{desc}</span>
                  </button>
                ))}
              </div>
            </Field>
            <button
              type="submit"
              disabled={!staffName.trim() || staffPhone.length !== 10 || staffBusy}
              className="w-full py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold disabled:opacity-45"
            >
              {staffBusy ? 'Adding…' : 'Add Staff Member'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function MenuRow({ icon, title, subtitle, onClick }: { icon: React.ReactNode; title: string; subtitle?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full px-4 sm:px-5 py-4 flex items-center gap-3.5 hover:bg-slate-50 text-left transition-colors">
      <span className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-slate-900">{title}</span>
        {subtitle && <span className="block text-xs text-slate-500 truncate mt-0.5">{subtitle}</span>}
      </span>
      <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
    </button>
  );
}

function MenuLink({ icon, title, href }: { icon: React.ReactNode; title: string; href: string }) {
  return (
    <Link href={href} className="w-full px-4 sm:px-5 py-4 flex items-center gap-3.5 hover:bg-slate-50 transition-colors">
      <span className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 text-sm font-bold text-slate-900">{title}</span>
      <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
    </Link>
  );
}

function Section({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-4">
        {icon}
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-sm text-slate-500">{text}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
      <span>
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {hint && <span className="block text-xs text-slate-500 mt-0.5">{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-[#6C3CE9]" />
    </label>
  );
}
