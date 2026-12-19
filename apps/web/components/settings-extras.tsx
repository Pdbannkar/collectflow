'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar, ChevronRight, Download, FileText, Gift, HelpCircle, Info, Landmark,
  MessageCircle, Plus, ShieldCheck, Trash2, Upload, Users, Wallet, X,
} from 'lucide-react';
import { useStore, KycDocItem, shortDate } from '@/lib/store';
import { Card, Field, inputCls } from '@/components/ui';
import { cn, formatCurrency } from '@/lib/utils';
import { useKyc } from '@/components/business-kyc';
import { useSession } from '@/components/auth-gate';
import { COMPANY } from '@/lib/company';
import { SettlementCalendarView, WalletView } from '@/components/prd-sheets';

export function SettingsExtras() {
  const { user, demo } = useSession();
  const {
    settings, live, kycDocuments, uploadKycDocument, bankAccount, requestBankChange,
    walletBalance, staffMembers, addStaffMember, removeStaffMember, openSheet, showToast,
  } = useStore();
  const { kyc } = useKyc(live);

  const [bankChangeModal, setBankChangeModal] = useState(false);
  const [uploadModal, setUploadModal] = useState(false);
  const [staffModal, setStaffModal] = useState(false);

  const [docType, setDocType] = useState<KycDocItem['docType']>('PAN');
  const [docFileName, setDocFileName] = useState('');
  const [docBusy, setDocBusy] = useState(false);

  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<'ADMIN' | 'AGENT'>('AGENT');
  const [staffBusy, setStaffBusy] = useState(false);

  const businessName = (!demo && user?.business?.name) || settings.businessName || 'My Business';
  const signedPhone = demo ? (settings.businessPhone || '9820011223') : (user?.phone || settings.businessPhone || '');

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
    const msg = `Automate your recurring UPI AutoPay collections with CollectFlow at just 1% + GST. Join here: ${shareUrl}/register`;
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

  return (
    <div className="space-y-6">
      {/* Wallet */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Wallet className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-bold text-slate-900">Wallet ({formatCurrency(walletBalance ?? 0)})</h3>
            <p className="text-sm text-slate-500">Prepaid credits for ₹49 customer credit report checks.</p>
          </div>
        </div>
        <WalletView />
      </Card>

      {/* Settlement Bank Account */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Landmark className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-slate-900">Settlement bank account</h3>
              <p className="text-sm text-slate-500">Payouts settle T+1 working day directly here.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBankChangeModal(true)}
            className="px-3.5 py-2 rounded-xl border border-brand-600 text-brand-700 text-xs font-bold hover:bg-brand-50"
          >
            Change
          </button>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-2 gap-y-2.5 text-sm">
          <span className="text-slate-500">Account Holder</span>
          <span className="font-bold text-slate-900 text-right">{settledBank.holderName}</span>
          <span className="text-slate-500">Account Number</span>
          <span className="font-mono font-bold text-slate-900 text-right tabular-nums">{settledBank.maskedAccount}</span>
          <span className="text-slate-500">IFSC Code</span>
          <span className="font-mono font-bold text-slate-900 text-right">{settledBank.ifsc}</span>
        </div>
      </Card>

      {/* KYC Documents */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <FileText className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-slate-900">KYC Documents</h3>
              <p className="text-sm text-slate-500">PAN, Udyam &amp; GST registration proofs.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUploadModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold whitespace-nowrap"
          >
            <Upload className="w-4 h-4" /> Upload document
          </button>
        </div>
        {!kycDocuments || kycDocuments.length === 0 ? (
          <p className="text-sm text-slate-500">No documents uploaded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
            {kycDocuments.map((doc) => {
              const badgeCls =
                doc.status === 'APPROVED'
                  ? 'bg-emerald-50 text-emerald-700'
                  : doc.status === 'REJECTED'
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-amber-50 text-amber-700';
              return (
                <li key={doc.id} className="px-4 py-3.5 flex items-center justify-between gap-3 bg-white">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{doc.docType}</span>
                      <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', badgeCls)}>{doc.status}</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate">{doc.fileName} · {shortDate(doc.uploadedAt)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => showToast(`Downloading ${doc.fileName}…`)}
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

      {/* Manage Staff */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-slate-900">Manage Staff</h3>
              <p className="text-sm text-slate-500">Agents can create mandates and check reports; only Admins manage bank or staff.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStaffModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold whitespace-nowrap"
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
                  <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', st.role === 'ADMIN' ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-700')}>
                    {st.role === 'ADMIN' ? 'Admin' : 'Agent'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 tabular-nums">+91 {st.phone}</div>
              </div>
              {st.role !== 'ADMIN' && (
                <button type="button" onClick={() => removeStaffMember(st.id)} className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {/* Settlement Calendar */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Calendar className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-bold text-slate-900">Settlement Calendar</h3>
            <p className="text-sm text-slate-500">Active payout days and banking holidays.</p>
          </div>
        </div>
        <SettlementCalendarView />
      </Card>

      {/* More Section */}
      <Card className="divide-y divide-slate-100 overflow-hidden">
        <Link href="/company" className="px-5 py-4 flex items-center gap-3 hover:bg-slate-50">
          <Info className="w-5 h-5 text-slate-500" />
          <span className="flex-1 text-sm font-bold text-slate-900">About CollectFlow</span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </Link>
        <button type="button" onClick={referFriend} className="w-full px-5 py-4 flex items-center gap-3 hover:bg-slate-50 text-left">
          <Gift className="w-5 h-5 text-brand-600" />
          <span className="flex-1 text-sm font-bold text-slate-900">Refer a friend</span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
        <Link href="/terms" className="px-5 py-4 flex items-center gap-3 hover:bg-slate-50">
          <FileText className="w-5 h-5 text-slate-500" />
          <span className="flex-1 text-sm font-bold text-slate-900">Terms &amp; Conditions</span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </Link>
        <Link href="/privacy" className="px-5 py-4 flex items-center gap-3 hover:bg-slate-50">
          <ShieldCheck className="w-5 h-5 text-slate-500" />
          <span className="flex-1 text-sm font-bold text-slate-900">Privacy policy</span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </Link>
        <button type="button" onClick={() => openSheet({ type: 'help' })} className="w-full px-5 py-4 flex items-center gap-3 hover:bg-slate-50 text-left">
          <HelpCircle className="w-5 h-5 text-slate-500" />
          <span className="flex-1 text-sm font-bold text-slate-900">Help centre</span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      </Card>

      {/* Modals */}
      {bankChangeModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm" onClick={() => setBankChangeModal(false)}>
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div className="w-11 h-11 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center"><Landmark className="w-6 h-6" /></div>
              <button type="button" onClick={() => setBankChangeModal(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">Change Settlement Bank Account</h3>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Share any one of the following documents belonging to the <strong>same KYC entity</strong> via WhatsApp support:
              </p>
              <ul className="mt-3 space-y-1.5 text-sm font-semibold text-slate-800 list-disc list-inside">
                <li>Cancelled cheque</li>
                <li>Bank passbook (front page)</li>
                <li>Bank statement (showing account &amp; IFSC)</li>
              </ul>
            </div>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setBankChangeModal(false)} className="flex-1 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={handleBankChangeProceed} className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5">
                <MessageCircle className="w-4 h-4" /> Request for Change
              </button>
            </div>
          </div>
        </div>
      )}

      {uploadModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm" onClick={() => setUploadModal(false)}>
          <form onSubmit={handleDocUpload} className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Upload KYC Document</h3>
              <button type="button" onClick={() => setUploadModal(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100"><X className="w-5 h-5" /></button>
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
              <input type="file" accept=".pdf,image/*" className={inputCls} onChange={(e) => setDocFileName(e.target.files?.[0]?.name || '')} />
            </Field>
            <button type="submit" disabled={!docFileName || docBusy} className="w-full py-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold disabled:opacity-45">
              {docBusy ? 'Uploading…' : 'Submit Document'}
            </button>
          </form>
        </div>
      )}

      {staffModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-sm" onClick={() => setStaffModal(false)}>
          <form onSubmit={handleAddStaff} className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Add Staff Member</h3>
              <button type="button" onClick={() => setStaffModal(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100"><X className="w-5 h-5" /></button>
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
                  <button key={r} type="button" onClick={() => setStaffRole(r)} className={cn('p-3 rounded-xl border text-left', staffRole === r ? 'border-brand-600 bg-brand-50' : 'border-slate-200')}>
                    <span className="block text-sm font-bold text-slate-900">{label}</span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">{desc}</span>
                  </button>
                ))}
              </div>
            </Field>
            <button type="submit" disabled={!staffName.trim() || staffPhone.length !== 10 || staffBusy} className="w-full py-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold disabled:opacity-45">
              {staffBusy ? 'Adding…' : 'Add Staff Member'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
