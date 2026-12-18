'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  School, Utensils, Smartphone, Dumbbell, Building, Briefcase, Home,
  CheckCircle2, ArrowRight, ArrowLeft, RefreshCw, ShieldCheck, Check, User, AlertCircle, Landmark, Clock,
} from 'lucide-react';
import { verifyPan, validatePanFormat, PanCheck } from '@/lib/pan-verification';
import { api, publicApi, saveSession, currentUser, homeFor } from '@/lib/auth';
import { OtpChannel, OtpSent, OtherChannel } from '@/components/otp-channel';
import { Logo } from '@/components/brand';

/**
 * Sign-up in four steps:
 *  1. Mobile number (OTP)
 *  2. PAN, checked against the name and date of birth
 *  3. Business details; Udyam / GST numbers are saved but not checked yet
 *  4. Bank account, checked instantly; its name must match the business (or, for a proprietor or
 *     individual without Udyam, the PAN; an admin then reviews it)
 * After step 4 the business waits for approval. Until then AutoPay is capped at ₹10 a mandate and
 * ₹100 in total, and nothing is settled to it.
 */
const STEPS = ['Mobile', 'PAN', 'Business', 'Bank account'];

const categories = [
  { id: 'SCHOOL', label: 'School / College', icon: School, hint: 'Tuition, term & bus fees' },
  { id: 'RENT', label: 'Rent & Properties', icon: Home, hint: 'Tenants, flats, PG & commercial' },
  { id: 'TUITION', label: 'Coaching / Institute', icon: Building, hint: 'Course batches & instalments' },
  { id: 'MESS', label: 'Mess / Tiffin Service', icon: Utensils, hint: 'Monthly meal subscriptions' },
  { id: 'MOBILE_SHOP', label: 'Mobile & Electronics', icon: Smartphone, hint: 'Product instalments & EMIs' },
  { id: 'MEMBERSHIP', label: 'Gym / Fitness Club', icon: Dumbbell, hint: 'Monthly recurring memberships' },
  { id: 'OTHER', label: 'Other Business', icon: Briefcase, hint: 'Services, charges & recurring' },
];

const BUSINESS_TYPES = [
  { id: 'PROPRIETORSHIP', label: 'Proprietorship (one owner)' },
  { id: 'INDIVIDUAL', label: 'Individual (no shop or firm name)' },
  { id: 'PARTNERSHIP', label: 'Partnership firm' },
  { id: 'LLP', label: 'LLP' },
  { id: 'COMPANY', label: 'Private / public limited company' },
  { id: 'TRUST', label: 'Trust / Society / NGO' },
  { id: 'OTHER', label: 'Other' },
];
const PERSONAL = ['PROPRIETORSHIP', 'INDIVIDUAL'];

const input = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-brand-600 focus:outline-none bg-white';
const label = 'block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5';

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<null | { review: boolean }>(null);

  // 1 · Mobile
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [otpChannel, setOtpChannel] = useState<OtpChannel>('sms');
  const [otpChannels, setOtpChannels] = useState<OtpChannel[]>([]);
  const [phoneVerified, setPhoneVerified] = useState(false);

  // 2 · PAN
  const [pan, setPan] = useState('');
  const [panName, setPanName] = useState('');
  const [panDob, setPanDob] = useState('');
  const [panResult, setPanResult] = useState<PanCheck | null>(null);

  // 3 · Business
  const [biz, setBiz] = useState({ name: '', category: 'SCHOOL', businessType: '', email: '', address: '', city: '', state: '', pinCode: '', udyam: '', gstin: '' });
  const setB = (k: keyof typeof biz, v: string) => setBiz((p) => ({ ...p, [k]: v }));

  // 4 · Bank
  const [holder, setHolder] = useState('');
  const [account, setAccount] = useState('');
  const [account2, setAccount2] = useState('');
  const [ifsc, setIfsc] = useState('');

  // Returning mid-way: signed in without a business → step 2; business without a bank account → step 4.
  useEffect(() => {
    currentUser().then(async (u) => {
      if (!u) return;
      if (u.role !== 'BUSINESS_OWNER') return router.replace(homeFor(u));
      setPhone(u.phone);
      setOwnerName((p) => p || u.name || '');
      setPhoneVerified(true);
      if (!u.businessId) return setStep(2);
      try {
        const k = await api<{ bank?: { verified: boolean } }>('/kyc/business');
        if (k.bank?.verified) router.replace('/dashboard');
        else setStep(4);
      } catch {
        router.replace('/dashboard');
      }
    });
  }, [router]);

  const fail = (e: any, fallback: string) => setError(e?.message || fallback);

  // ── Step 1 ──
  const sendOtp = async (via?: OtpChannel) => {
    setLoading(true);
    try {
      const d = await publicApi<OtpSent>('/auth/otp/send', { phone, purpose: 'register', ...(via ? { channel: via } : {}) });
      setDevOtp(d?.otp ?? '');
      setOtpChannel(d?.channel ?? 'sms');
      setOtpChannels(d?.channels ?? []);
      setOtpSent(true);
      setOtp('');
    } catch (e) {
      fail(e, 'Could not send the code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const verifyPhone = async () => {
    setLoading(true);
    try {
      const d = await publicApi('/auth/otp/verify', { phone, otp, purpose: 'register' });
      saveSession(d);
      if (d.user?.businessId) return router.push(homeFor(d.user));
      setPhoneVerified(true);
      setStep(2);
    } catch (e) {
      fail(e, 'Wrong code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const submit1 = () => {
    if (ownerName.trim().length < 2) return setError('Please enter your full name.');
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Please enter a valid 10-digit mobile number.');
    if (phoneVerified) return setStep(2);
    if (!otpSent) return void sendOtp();
    if (otp.length !== 6) return setError('Please enter the 6-digit code we sent you.');
    void verifyPhone();
  };

  // The PAN check needs the name as printed on the card; start from the owner's name in step 1.
  useEffect(() => {
    if (step === 2 && !panName && ownerName) setPanName(ownerName);
  }, [step, panName, ownerName]);

  // ── Step 2 ──
  const submit2 = async () => {
    if (panResult?.ok) return setStep(3);
    const fmt = validatePanFormat(pan);
    if (!fmt.valid) return setError(fmt.error || 'Enter a valid PAN.');
    if (panName.trim().length < 2 || !panDob) return setError('Enter the name as on the PAN card and the date of birth.');
    setLoading(true);
    try {
      const r = await verifyPan(pan, panName, panDob);
      if (!r.ok) return setError(r.message);
      setPanResult(r);
      // A personal PAN usually means a proprietorship; suggest it.
      if (!biz.businessType && fmt.entityType?.startsWith('Individual')) setB('businessType', 'PROPRIETORSHIP');
    } catch (e) {
      fail(e, 'PAN check is not responding. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 3 ──
  const submit3 = async () => {
    if (!biz.businessType) return setError('Choose your type of business.');
    if (biz.name.trim().length < 2) return setError('Enter your business name.');
    if (!biz.email.includes('@')) return setError('Enter a valid business email.');
    if (!biz.city.trim() || !biz.state.trim()) return setError('Enter city and state.');
    if (!panResult?.ok) return setStep(2);
    setLoading(true);
    try {
      const d = await api('/businesses/register', {
        method: 'POST',
        json: {
          name: biz.name.trim(), category: biz.category, businessType: biz.businessType, ownerName: ownerName.trim(), phone,
          email: biz.email.trim(), address: biz.address.trim(), city: biz.city.trim(), state: biz.state.trim(), pinCode: biz.pinCode.trim(),
          udyam: biz.udyam.trim() || undefined, gstin: biz.gstin.trim() || undefined,
          pan: pan.trim().toUpperCase(), panProof: panResult.proof,
        },
      });
      saveSession(d);
      setHolder((h) => h || biz.name.trim());
      setStep(4);
    } catch (e: any) {
      if (e?.status === 401) {
        setPhoneVerified(false);
        setOtpSent(false);
        setStep(1);
        setError('Your session expired. Please verify your mobile number again.');
      } else if (e?.status === 409) {
        setError('This number already has a business. Please sign in instead.');
      } else if (/verify your pan/i.test(e?.message ?? '')) {
        setPanResult(null);
        setStep(2);
        setError('Your PAN check expired. Please verify it again.');
      } else fail(e, 'Could not create your business. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 4 ──
  const submit4 = async () => {
    if (account !== account2) return setError('The two account numbers are different.');
    setLoading(true);
    try {
      const k = await api<{ bank?: { match: 'BUSINESS' | 'PAN' } }>('/kyc/business/bank', {
        method: 'POST',
        json: { ifsc, accountNumber: account, holderName: holder.trim() || undefined },
      });
      setDone({ review: k.bank?.match === 'PAN' });
    } catch (e) {
      fail(e, 'Could not verify this account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (step === 1) submit1();
    else if (step === 2) void submit2();
    else if (step === 3) void submit3();
    else void submit4();
  };

  const personal = PERSONAL.includes(biz.businessType);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute top-0 right-1/4 w-[600px] h-[500px] bg-brand-200/40 blur-3xl pointer-events-none -z-10" />

      <div className="sm:mx-auto sm:w-full sm:max-w-2xl text-center mb-6">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <Logo size="lg" />
        </Link>
        <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Register your business</h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">Four quick steps. Have your PAN and bank details ready.</p>
      </div>

      {!done && (
        <div className="sm:mx-auto sm:w-full sm:max-w-2xl mb-6">
          <ol className="flex items-center justify-between relative">
            <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-slate-200 -z-10 -translate-y-1/2" />
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-2 bg-slate-100 px-2 sm:px-3 py-1 rounded-full">
                <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${step >= i + 1 ? 'bg-brand-600 text-white' : 'bg-slate-300 text-slate-600'}`}>
                  {step > i + 1 ? <Check className="w-4 h-4" /> : i + 1}
                </span>
                <span className="text-xs font-bold text-slate-700 hidden sm:inline">{s}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="sm:mx-auto sm:w-full sm:max-w-2xl">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-2xl shadow-slate-200/80 rounded-3xl border border-slate-200/90">
          {done ? (
            <div className="text-center space-y-4">
              <Clock className="w-14 h-14 text-brand-600 mx-auto" />
              <h3 className="text-xl font-bold text-slate-900">Sign-up complete. Your business is under review.</h3>
              <p className="text-sm text-slate-600">
                {done.review
                  ? 'Your bank account is in your own name, so our team will check it before money can be paid into it.'
                  : 'We will approve your business once PayU has verified it.'}{' '}
                Until then you can already add customers and set up AutoPay of up to ₹10 per customer (₹100 in total). Collections are paid out after approval.
              </p>
              <p className="text-xs text-slate-500">Your PAN and bank account are now locked. To change them later, contact CollectFlow support from your registered email.</p>
              <button onClick={() => router.push('/dashboard')} className="w-full py-3.5 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700">
                Go to dashboard
              </button>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-6 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" /> {error}
                </div>
              )}

              <form onSubmit={onSubmit} className="space-y-6">
                {step === 1 && (
                  <>
                    <Head n={1} title="Your mobile number" text="You will sign in with this number. We send a code to confirm it." />
                    <div>
                      <label className={label}>Full name of owner *</label>
                      <div className="relative flex items-center rounded-xl border border-slate-300 focus-within:border-brand-600 bg-white overflow-hidden">
                        <User className="w-4 h-4 text-slate-400 ml-3.5" />
                        <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="e.g. Rajesh Kumar" className="w-full px-2.5 py-3 text-sm focus:outline-none" autoFocus />
                      </div>
                    </div>
                    <div>
                      <label className={label}>Mobile number *</label>
                      <div className="flex items-center rounded-xl border border-slate-300 focus-within:border-brand-600 bg-white overflow-hidden">
                        <span className="px-3.5 py-3 bg-slate-50 border-r border-slate-200 text-sm font-bold text-slate-600">+91</span>
                        <input
                          type="tel" inputMode="numeric" maxLength={10} value={phone} disabled={otpSent || phoneVerified}
                          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="98765 43210" className="w-full px-3.5 py-3 text-sm focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                        />
                        {phoneVerified && <span className="pr-3.5 text-emerald-600 text-xs font-bold inline-flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Verified</span>}
                      </div>
                    </div>
                    {otpSent && !phoneVerified && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label htmlFor="reg-otp" className={label + ' mb-0'}>6-digit code sent {otpChannel === 'whatsapp' ? 'on WhatsApp' : 'by SMS'} *</label>
                          <button type="button" onClick={() => { setOtpSent(false); setOtp(''); setDevOtp(''); }} className="text-xs font-semibold text-brand-600 hover:underline">Change number</button>
                        </div>
                        <input
                          id="reg-otp" inputMode="numeric" autoComplete="one-time-code" value={otp} autoFocus
                          onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="••••••"
                          className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-center text-xl tracking-[0.5em] font-mono font-bold focus:border-brand-600 focus:outline-none"
                        />
                        {devOtp && <p className="text-xs text-amber-800 mt-1.5">Local development only: your code is <strong className="font-mono">{devOtp}</strong></p>}
                        <button type="button" onClick={() => void sendOtp()} disabled={loading} className="text-xs font-semibold text-brand-600 hover:underline mt-1.5">Resend code</button>
                        <div className="text-xs"><OtherChannel current={otpChannel} channels={otpChannels} loading={loading} onPick={(c) => void sendOtp(c)} /></div>
                      </div>
                    )}
                    <Next loading={loading}>{phoneVerified ? 'Continue' : otpSent ? 'Verify & continue' : 'Send code'}</Next>
                  </>
                )}

                {step === 2 && (
                  <>
                    <Head n={2} title="PAN" text="Your personal PAN (for a proprietor or individual) or the firm's PAN. Checked instantly with the Income Tax Department." />
                    <div>
                      <label className={label}>PAN *</label>
                      <input
                        value={pan} maxLength={10} disabled={!!panResult?.ok} placeholder="ABCDE1234F"
                        onChange={(e) => { setPan(e.target.value.toUpperCase()); setPanResult(null); }}
                        className={`${input} font-mono uppercase tracking-wider font-bold disabled:bg-slate-50`}
                      />
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className={label}>Name on PAN *</label>
                        <input value={panName} disabled={!!panResult?.ok} placeholder="Name on PAN card" onChange={(e) => { setPanName(e.target.value); setPanResult(null); }} className={`${input} disabled:bg-slate-50`} />
                        <p className="text-[11px] text-slate-500 mt-1">Filled in from step 1. Change it only if your PAN card spells it differently.</p>
                      </div>
                      <div>
                        <label className={label}>Date of birth *</label>
                        <input type="date" value={panDob} disabled={!!panResult?.ok} max={new Date().toISOString().slice(0, 10)} onChange={(e) => { setPanDob(e.target.value); setPanResult(null); }} className={`${input} disabled:bg-slate-50`} />
                        <p className="text-[11px] text-slate-500 mt-1">For a firm or company PAN, the date of registration.</p>
                      </div>
                    </div>
                    {panResult?.ok && (
                      <p className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4" /> {panResult.message} Name and date of birth match.
                      </p>
                    )}
                    <Nav back={() => setStep(1)} loading={loading}>{panResult?.ok ? 'Continue' : 'Verify PAN'}</Nav>
                  </>
                )}

                {step === 3 && (
                  <>
                    <Head n={3} title="Business details" text="Udyam and GST numbers are saved now and checked later, only if needed." />
                    <div>
                      <label className={label}>Type of business *</label>
                      <select value={biz.businessType} onChange={(e) => setB('businessType', e.target.value)} className={input}>
                        <option value="">Choose…</option>
                        {BUSINESS_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={label}>What do you collect for? *</label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {categories.map((c) => {
                          const Icon = c.icon;
                          const on = biz.category === c.id;
                          return (
                            <button key={c.id} type="button" onClick={() => setB('category', c.id)} className={`p-3 rounded-xl border text-left ${on ? 'bg-brand-50 border-brand-600 ring-2 ring-brand-500/20' : 'bg-slate-50 hover:bg-slate-100 border-slate-200'}`}>
                              <Icon className={`w-5 h-5 mb-1.5 ${on ? 'text-brand-600' : 'text-slate-500'}`} />
                              <span className="text-xs font-bold block text-slate-800">{c.label}</span>
                              <span className="text-[10px] text-slate-500 block">{c.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className={label}>Business name *</label>
                        <input value={biz.name} onChange={(e) => setB('name', e.target.value)} placeholder="As on your bank account" className={input} />
                        <p className="text-[11px] text-slate-500 mt-1">Your bank account name must match this{personal ? ', or the name on your PAN' : ''}.</p>
                      </div>
                      <div>
                        <label className={label}>Business email *</label>
                        <input type="email" value={biz.email} onChange={(e) => setB('email', e.target.value)} placeholder="you@business.com" className={input} />
                      </div>
                    </div>
                    <div>
                      <label className={label}>Address</label>
                      <input value={biz.address} onChange={(e) => setB('address', e.target.value)} className={input} />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div><label className={label}>City *</label><input value={biz.city} onChange={(e) => setB('city', e.target.value)} className={input} /></div>
                      <div><label className={label}>State *</label><input value={biz.state} onChange={(e) => setB('state', e.target.value)} className={input} /></div>
                      <div className="col-span-2 sm:col-span-1"><label className={label}>PIN code</label><input inputMode="numeric" maxLength={6} value={biz.pinCode} onChange={(e) => setB('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))} className={input} /></div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className={label}>Udyam number</label>
                        <input value={biz.udyam} onChange={(e) => setB('udyam', e.target.value.toUpperCase())} placeholder="UDYAM-MH-12-1234567" className={`${input} font-mono uppercase`} />
                      </div>
                      <div>
                        <label className={label}>GSTIN</label>
                        <input value={biz.gstin} maxLength={15} onChange={(e) => setB('gstin', e.target.value.toUpperCase())} placeholder="27ABCDE1234F1Z5" className={`${input} font-mono uppercase`} />
                      </div>
                    </div>
                    {personal && biz.udyam.trim() && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">With a Udyam number, your bank account must be in the business name above.</p>
                    )}
                    <Nav back={() => setStep(2)} loading={loading}>Save & continue</Nav>
                  </>
                )}

                {step === 4 && (
                  <>
                    <Head n={4} title="Bank account for payouts" text="Checked instantly, without sending money. Your collections are paid into this account." />
                    <div>
                      <label className={label}>Account holder name</label>
                      <input value={holder} onChange={(e) => setHolder(e.target.value)} className={input} />
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className={label}>Account number *</label>
                        <input inputMode="numeric" autoComplete="off" value={account} onChange={(e) => setAccount(e.target.value.replace(/\s/g, ''))} className={`${input} font-mono`} />
                      </div>
                      <div>
                        <label className={label}>Account number again *</label>
                        <input inputMode="numeric" autoComplete="off" value={account2} onPaste={(e) => e.preventDefault()} onChange={(e) => setAccount2(e.target.value.replace(/\s/g, ''))} className={`${input} font-mono`} />
                      </div>
                    </div>
                    <div>
                      <label className={label}>IFSC *</label>
                      <input maxLength={11} value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="HDFC0001234" className={`${input} font-mono uppercase tracking-wider`} />
                    </div>
                    <p className="text-xs text-slate-500 flex gap-1.5">
                      <Landmark className="w-4 h-4 flex-shrink-0" />
                      The name at the bank must match your business name. We keep only the IFSC, the last 4 digits and that name.
                    </p>
                    <button
                      type="submit"
                      disabled={loading || ifsc.length !== 11 || account.length < 6 || account !== account2}
                      className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50"
                    >
                      {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} Verify account & finish
                    </button>
                    <button type="button" onClick={() => router.push('/dashboard')} className="w-full text-xs font-semibold text-slate-500 hover:underline">
                      Do this later (AutoPay stays off until it is done)
                    </button>
                  </>
                )}
              </form>

              <div className="pt-6 mt-6 border-t border-slate-100 text-center">
                <p className="text-xs text-slate-500">
                  Already have an account? <Link href="/login" className="font-bold text-brand-600 hover:underline">Sign in →</Link>
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Head({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <div className="border-b border-slate-100 pb-4">
      <h3 className="text-lg font-bold text-slate-900">Step {n}: {title}</h3>
      <p className="text-xs text-slate-500 mt-0.5">{text}</p>
    </div>
  );
}

function Next({ loading, children }: { loading: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={loading} className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60">
      {loading && <RefreshCw className="w-4 h-4 animate-spin" />} {children} {!loading && <ArrowRight className="w-4 h-4" />}
    </button>
  );
}

function Nav({ back, loading, children }: { back: () => void; loading: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 pt-2">
      <button type="button" onClick={back} className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>
      <div className="flex-1"><Next loading={loading}>{children}</Next></div>
    </div>
  );
}
