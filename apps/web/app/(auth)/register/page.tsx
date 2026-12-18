'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  School, Utensils, Smartphone, Dumbbell, Building, Briefcase, Home,
  CheckCircle2, ArrowRight, ArrowLeft, RefreshCw, ShieldCheck,
  Check, Sparkles, Building2, MapPin, Mail, Phone, User, AlertCircle
} from 'lucide-react';
import { verifyPan, validatePanFormat, PanCheck } from '@/lib/pan-verification';
import { api, publicApi, saveSession, currentUser, homeFor } from '@/lib/auth';
import { OtpChannel, OtpSent, OtherChannel } from '@/components/otp-channel';
import { Logo } from '@/components/brand';

export default function RegisterPage() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Phone verification (step 1)
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [otpChannel, setOtpChannel] = useState<OtpChannel>('sms');
  const [otpChannels, setOtpChannels] = useState<OtpChannel[]>([]);
  const [phoneVerified, setPhoneVerified] = useState(false);

  // PAN Verification State
  const [panInput, setPanInput] = useState<string>('');
  const [isVerifyingPan, setIsVerifyingPan] = useState<boolean>(false);
  const [panResult, setPanResult] = useState<PanCheck | null>(null);
  const [panName, setPanName] = useState<string>('');
  const [panDob, setPanDob] = useState<string>('');
  const [panError, setPanError] = useState<string>('');

  // Form State
  const [formData, setFormData] = useState({
    // Step 1: Owner & Auth
    ownerName: '',
    phone: '',
    // Step 2: Business Details
    businessName: '',
    category: 'SCHOOL',
    email: '',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    gstin: '',
    // Step 3: Collection Preferences
    primaryFrequency: 'MONTHLY',
    estimatedCustomers: '100',
    preferredRail: 'UPI_AUTOPAY',
  });

  const categories = [
    { id: 'SCHOOL', label: 'School / College', icon: School, hint: 'Tuition, term & bus fees' },
    { id: 'RENT', label: 'Rent & Properties', icon: Home, hint: 'Tenants, flats, PG & commercial' },
    { id: 'TUITION', label: 'Coaching / Institute', icon: Building, hint: 'Course batches & instalments' },
    { id: 'MESS', label: 'Mess / Tiffin Service', icon: Utensils, hint: 'Monthly meal subscriptions' },
    { id: 'MOBILE_SHOP', label: 'Mobile & Electronics', icon: Smartphone, hint: 'Product instalments & EMIs' },
    { id: 'MEMBERSHIP', label: 'Gym / Fitness Club', icon: Dumbbell, hint: 'Monthly recurring memberships' },
    { id: 'OTHER', label: 'Other Business', icon: Briefcase, hint: 'Services, charges & recurring' },
  ];

  const handleFieldChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleVerifyPan = async () => {
    const format = validatePanFormat(panInput);
    if (!format.valid) {
      setPanError(format.error || 'Invalid PAN structure');
      setPanResult(null);
      return;
    }

    setIsVerifyingPan(true);
    setPanError('');
    try {
      const name = (panName || formData.ownerName).trim();
      if (name.length < 2 || !panDob) {
        setPanError('Enter the name exactly as on the PAN card and the date of birth.');
        return;
      }
      const result = await verifyPan(panInput, name, panDob);
      setPanResult(result.ok ? result : null);
      if (!result.ok) setPanError(result.message);
    } catch (err: any) {
      setPanError(err?.message || 'PAN verification is not responding. Please try again, or skip it for now.');
    } finally {
      setIsVerifyingPan(false);
    }
  };

  // Signed in already (e.g. verified the phone earlier but didn't finish)? Skip to step 2.
  useEffect(() => {
    currentUser().then((u) => {
      if (!u) return;
      if (u.businessId) return router.replace(homeFor(u));
      setFormData((prev) => ({ ...prev, phone: u.phone, ownerName: prev.ownerName || u.name || '' }));
      setPhoneVerified(true);
      setCurrentStep(2);
    });
  }, [router]);

  const sendOtp = async (via?: OtpChannel) => {
    const cleanPhone = formData.phone.replace(/\D/g, '');
    setLoading(true);
    try {
      const data = await publicApi<OtpSent>('/auth/otp/send', { phone: cleanPhone, purpose: 'register', ...(via ? { channel: via } : {}) });
      setDevOtp(data?.otp ?? '');
      setOtpChannel(data?.channel ?? 'sms');
      setOtpChannels(data?.channels ?? []);
      setOtpSent(true);
      setOtp('');
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not send the OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const verifyPhone = async () => {
    const cleanPhone = formData.phone.replace(/\D/g, '');
    setLoading(true);
    try {
      const data = await publicApi('/auth/otp/verify', { phone: cleanPhone, otp, purpose: 'register' });
      saveSession(data);
      if (data.user?.businessId) {
        router.push(homeFor(data.user));
        return;
      }
      setPhoneVerified(true);
      setCurrentStep(2);
    } catch (err: any) {
      setErrorMessage(err.message || 'Wrong OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (currentStep === 1) {
      if (!formData.ownerName.trim()) {
        setErrorMessage('Please enter your full name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(formData.phone.replace(/\D/g, ''))) {
        setErrorMessage('Please enter a valid 10-digit mobile number.');
        return;
      }
      if (phoneVerified) return setCurrentStep(2);
      if (!otpSent) return void sendOtp();
      if (otp.length !== 6) {
        setErrorMessage('Please enter the 6-digit code we sent you.');
        return;
      }
      void verifyPhone();
    } else if (currentStep === 2) {
      if (!formData.businessName.trim()) {
        setErrorMessage('Please enter your business or institution name.');
        return;
      }
      if (!formData.email.trim() || !formData.email.includes('@')) {
        setErrorMessage('Please enter a valid business email.');
        return;
      }
      if (!formData.city.trim() || !formData.state.trim()) {
        setErrorMessage('Please enter city and state.');
        return;
      }
      setCurrentStep(3);
    } else if (currentStep === 3) {
      handleFinalSubmit();
    }
  };

  const handleFinalSubmit = async () => {
    setLoading(true);
    setErrorMessage('');

    try {
      const data = await api('/businesses/register', {
        method: 'POST',
        json: {
          name: formData.businessName.trim(),
          category: formData.category,
          ownerName: formData.ownerName.trim(),
          phone: formData.phone.replace(/\D/g, ''),
          email: formData.email.trim(),
          address: formData.address.trim(),
          city: formData.city.trim(),
          state: formData.state.trim(),
          pinCode: formData.pinCode.trim(),
          gstin: formData.gstin.trim() || undefined,
          pan: panResult?.ok ? panInput.trim().toUpperCase() : undefined,
          panProof: panResult?.ok ? panResult.proof : undefined,
        },
      });
      saveSession(data);
      router.push('/dashboard');
    } catch (err: any) {
      if (err?.status === 401) {
        setPhoneVerified(false);
        setOtpSent(false);
        setCurrentStep(1);
        setErrorMessage('Your session expired. Please verify your mobile number again.');
      } else if (err?.status === 409) {
        setErrorMessage('This number already has a business registered. Please sign in instead.');
      } else {
        setErrorMessage(err.message || 'Could not register your business. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      
      {/* Background ambient accents */}
      <div className="absolute top-0 right-1/4 w-[600px] h-[500px] bg-brand-200/40 blur-3xl pointer-events-none -z-10" />

      {/* Brand Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl text-center mb-6">
        <Link href="/" className="inline-flex items-center gap-2.5 group">
          <Logo size="lg" />
        </Link>
        <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Register Your Business
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Start collecting fees, subscriptions & instalments with UPI AutoPay in 3 minutes.
        </p>
      </div>

      {/* Wizard Progress Stepper */}
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl mb-6">
        <div className="flex items-center justify-between relative">
          <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-slate-200 -z-10 -translate-y-1/2" />
          
          {/* Step 1 Pill */}
          <div className="flex items-center gap-2 bg-slate-100 px-3 py-1 rounded-full">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
              currentStep >= 1 ? 'bg-brand-600 text-white shadow-sm' : 'bg-slate-300 text-slate-600'
            }`}>
              {currentStep > 1 ? <Check className="w-4 h-4" /> : '1'}
            </span>
            <span className="text-xs font-bold text-slate-700 hidden sm:inline">Owner Info</span>
          </div>

          {/* Step 2 Pill */}
          <div className="flex items-center gap-2 bg-slate-100 px-3 py-1 rounded-full">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
              currentStep >= 2 ? 'bg-brand-600 text-white shadow-sm' : 'bg-slate-300 text-slate-600'
            }`}>
              {currentStep > 2 ? <Check className="w-4 h-4" /> : '2'}
            </span>
            <span className="text-xs font-bold text-slate-700 hidden sm:inline">Business Details</span>
          </div>

          {/* Step 3 Pill */}
          <div className="flex items-center gap-2 bg-slate-100 px-3 py-1 rounded-full">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
              currentStep >= 3 ? 'bg-brand-600 text-white shadow-sm' : 'bg-slate-300 text-slate-600'
            }`}>
              3
            </span>
            <span className="text-xs font-bold text-slate-700 hidden sm:inline">Collection Setup</span>
          </div>
        </div>
      </div>

      {/* Main Registration Card */}
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-2xl shadow-slate-200/80 rounded-3xl border border-slate-200/90">
          
          {errorMessage && (
            <div className="mb-6 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleNextStep}>
            
            {/* ─── STEP 1: OWNER SETUP ─── */}
            {currentStep === 1 && (
              <div className="space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h3 className="text-lg font-bold text-slate-900">Step 1: Account & Primary Contact</h3>
                  <p className="text-xs text-slate-500 mt-0.5">We will send verification OTP and payment notifications here.</p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                      Full Name of Owner / Administrator *
                    </label>
                    <div className="relative rounded-xl border border-slate-300 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-500/20 bg-white transition-all overflow-hidden flex items-center">
                      <span className="pl-3.5 pr-2 text-slate-400">
                        <User className="w-4 h-4" />
                      </span>
                      <input
                        type="text"
                        value={formData.ownerName}
                        onChange={(e) => handleFieldChange('ownerName', e.target.value)}
                        placeholder="e.g. Rajesh Kumar"
                        className="w-full px-2 py-3 text-slate-900 text-sm focus:outline-none"
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                      Mobile Number (For WhatsApp / SMS alerts) *
                    </label>
                    <div className="relative rounded-xl border border-slate-300 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-500/20 bg-white transition-all overflow-hidden flex items-center">
                      <div className="flex items-center gap-1 pl-3.5 pr-2 py-3 bg-slate-50 border-r border-slate-200 text-slate-600 text-sm font-bold">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        value={formData.phone}
                        onChange={(e) => handleFieldChange('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="98765 43210"
                        maxLength={10}
                        disabled={otpSent || phoneVerified}
                        className="w-full px-3.5 py-3 text-slate-900 text-sm focus:outline-none font-medium disabled:bg-slate-50 disabled:text-slate-500"
                        required
                      />
                      {phoneVerified && (
                        <span className="pr-3.5 text-emerald-600 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap">
                          <CheckCircle2 className="w-4 h-4" /> Verified
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">You&apos;ll sign in with this number.</p>
                  </div>

                  {otpSent && !phoneVerified && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label htmlFor="reg-otp" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          6-digit code sent {otpChannel === 'whatsapp' ? 'on WhatsApp' : 'by SMS'} *
                        </label>
                        <button type="button" onClick={() => { setOtpSent(false); setOtp(''); setDevOtp(''); }} className="text-xs font-semibold text-brand-600 hover:underline">
                          Change number
                        </button>
                      </div>
                      <input
                        id="reg-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••••"
                        autoFocus
                        className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-center text-xl tracking-[0.5em] font-mono font-bold focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 focus:outline-none"
                      />
                      {devOtp && (
                        <p className="text-xs text-amber-800 mt-1.5">Local development only: your code is <strong className="font-mono">{devOtp}</strong></p>
                      )}
                      <button type="button" onClick={() => void sendOtp()} disabled={loading} className="text-xs font-semibold text-brand-600 hover:underline mt-1.5">
                        Resend code
                      </button>
                      <div className="text-xs">
                        <OtherChannel current={otpChannel} channels={otpChannels} loading={loading} onPick={(c) => void sendOtp(c)} />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 shadow-md shadow-brand-600/25 transition-all"
                  >
                    {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                    {phoneVerified ? 'Continue to business profile' : otpSent ? 'Verify & continue' : 'Send OTP to verify number'}
                    {!loading && <ArrowRight className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* ─── STEP 2: BUSINESS DETAILS ─── */}
            {currentStep === 2 && (
              <div className="space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h3 className="text-lg font-bold text-slate-900">Step 2: Business Category & Details</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Select how your customers will be categorized on receipts and invoices.</p>
                </div>

                {/* Category Grid */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                    Select Your Business Category *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {categories.map((cat) => {
                      const Icon = cat.icon;
                      const isSelected = formData.category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleFieldChange('category', cat.id)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between ${
                            isSelected
                              ? 'bg-brand-50 border-brand-600 ring-2 ring-brand-500/20 text-brand-950 font-bold'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                          }`}
                        >
                          <Icon className={`w-5 h-5 mb-2 ${isSelected ? 'text-brand-600' : 'text-slate-500'}`} />
                          <span className="text-xs font-bold leading-tight block">{cat.label}</span>
                          <span className="text-[10px] text-slate-500 mt-1 leading-tight block">{cat.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Name & Email */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Business / Institution Name *
                    </label>
                    <input
                      type="text"
                      value={formData.businessName}
                      onChange={(e) => handleFieldChange('businessName', e.target.value)}
                      placeholder="e.g. Oxford Public School"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-brand-600 focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Business Email *
                    </label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => handleFieldChange('email', e.target.value)}
                      placeholder="admin@school.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-brand-600 focus:outline-none"
                      required
                    />
                  </div>
                </div>

                {/* Location */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">City *</label>
                    <input
                      type="text"
                      value={formData.city}
                      onChange={(e) => handleFieldChange('city', e.target.value)}
                      placeholder="Pune"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-brand-600 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">State *</label>
                    <input
                      type="text"
                      value={formData.state}
                      onChange={(e) => handleFieldChange('state', e.target.value)}
                      placeholder="Maharashtra"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-brand-600 focus:outline-none"
                      required
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">PIN Code</label>
                    <input
                      type="text"
                      value={formData.pinCode}
                      onChange={(e) => handleFieldChange('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="411001"
                      maxLength={6}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                </div>

                {/* ─── PAN Card Verification Block ─── */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-brand-50/40 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 text-xs">
                      <ShieldCheck className="w-4 h-4 text-brand-600" />
                      Business / Proprietor PAN (optional)
                    </label>
                    <span className="text-[10px] font-semibold text-brand-600 bg-brand-100/60 px-2 py-0.5 rounded">
                      ITD Verification
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={panInput}
                      maxLength={10}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setPanInput(val);
                        setPanError('');
                        if (panResult) setPanResult(null);
                      }}
                      placeholder="e.g. ABCDE1234F"
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono uppercase font-bold text-slate-900 focus:border-brand-600 focus:outline-none text-sm tracking-wider"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyPan}
                      disabled={isVerifyingPan || panInput.trim().length !== 10 || !panDob}
                      className="px-4 py-2.5 rounded-xl font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all inline-flex items-center gap-1.5 text-xs whitespace-nowrap shadow-sm"
                    >
                      {isVerifyingPan ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Verifying...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Verify PAN
                        </>
                      )}
                    </button>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={panName}
                      onChange={(e) => {
                        setPanName(e.target.value);
                        setPanError('');
                        if (panResult) setPanResult(null);
                      }}
                      placeholder={formData.ownerName || 'Name as on PAN card'}
                      aria-label="Name as on the PAN card"
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-brand-600 focus:outline-none text-sm"
                    />
                    <input
                      type="date"
                      value={panDob}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => {
                        setPanDob(e.target.value);
                        setPanError('');
                        if (panResult) setPanResult(null);
                      }}
                      aria-label="Date of birth on the PAN card (or date of registration for a firm)"
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 focus:border-brand-600 focus:outline-none text-sm"
                    />
                  </div>

                  {panError && (
                    <div className="flex items-center gap-1.5 text-[11px] text-rose-600 font-medium">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{panError}</span>
                    </div>
                  )}

                  {panResult && panResult.ok && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1 animate-fade-in">
                      <div className="flex items-center justify-between font-bold text-emerald-800">
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" /> PAN verified
                        </span>
                        <span className="bg-emerald-200/60 text-emerald-900 px-2 py-0.5 rounded text-[10px] uppercase font-mono">
                          {validatePanFormat(panInput).entityType}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-900">{panResult.message} Name and date of birth match.</p>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-400">
                    Optional. Use the date of birth for a personal PAN, or the date of registration for a firm or company.
                  </p>
                </div>

                <div className="flex items-center gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back
                  </button>
                  <button
                    type="submit"
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 shadow-md transition-all"
                  >
                    Next: Collection Setup <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ─── STEP 3: COLLECTION SETUP ─── */}
            {currentStep === 3 && (
              <div className="space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h3 className="text-lg font-bold text-slate-900">Step 3: Collection Rules & Preferences</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Customize your automatic fee debit engine and frequencies.</p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                      Primary Fee / Collection Frequency
                    </label>
                    <select
                      value={formData.primaryFrequency}
                      onChange={(e) => handleFieldChange('primaryFrequency', e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:border-brand-600 focus:outline-none bg-white font-medium"
                    >
                      <option value="MONTHLY">Monthly Recurring (Most common for Fees & EMIs)</option>
                      <option value="QUARTERLY">Quarterly (School 3-Month Terms)</option>
                      <option value="WEEKLY">Weekly Collections</option>
                      <option value="DAILY">Daily Collections (Mess / Daily Dues)</option>
                      <option value="CUSTOM">Custom Schedule per Customer</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                      Preferred Automatic Payment Rail
                    </label>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div
                        onClick={() => handleFieldChange('preferredRail', 'UPI_AUTOPAY')}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                          formData.preferredRail === 'UPI_AUTOPAY'
                            ? 'bg-brand-50 border-brand-600 ring-2 ring-brand-500/20'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-xs font-bold text-slate-900 block">UPI AutoPay (NPCI)</span>
                        <span className="text-[11px] text-slate-500 block mt-1">GPay, PhonePe, Paytm recurring auto-debit.</span>
                      </div>

                      <div
                        onClick={() => handleFieldChange('preferredRail', 'PAYMENT_LINK')}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                          formData.preferredRail === 'PAYMENT_LINK'
                            ? 'bg-brand-50 border-brand-600 ring-2 ring-brand-500/20'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-xs font-bold text-slate-900 block">WhatsApp Payment Links</span>
                        <span className="text-[11px] text-slate-500 block mt-1">One-click UPI links dispatched before due date.</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-600" /> No setup or monthly fee
                    </p>
                    <p className="text-[11px]">
                      You pay nothing to sign up or to use CollectFlow. A small fee applies only when a payment is collected.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 shadow-xl shadow-brand-600/30 transition-all"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Provisioning Account...
                      </>
                    ) : (
                      <>
                        Complete & Launch Dashboard <CheckCircle2 className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

          </form>

          {/* Switch to login */}
          <div className="pt-6 mt-6 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-500">
              Already have an account?{' '}
              <Link href="/login" className="font-bold text-brand-600 hover:underline">
                Sign in to your portal →
              </Link>
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}
