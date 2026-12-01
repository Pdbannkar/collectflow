'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, ArrowRight, Sparkles, RefreshCw, AlertCircle, ArrowLeft, KeyRound, MessageCircle } from 'lucide-react';
import { publicApi, saveSession, homeFor, startDemo, currentUser } from '@/lib/auth';
import { OtpChannel, OtpSent, OtherChannel } from '@/components/otp-channel';

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [resendTimer, setResendTimer] = useState(30);
  const [channel, setChannel] = useState<OtpChannel>('sms');
  const [channels, setChannels] = useState<OtpChannel[]>([]);

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Already signed in? Go straight to the right place.
  useEffect(() => {
    currentUser().then((u) => u && router.replace(homeFor(u)));
  }, [router]);

  useEffect(() => {
    if (step !== 'otp' || resendTimer <= 0) return;
    const t = setInterval(() => setResendTimer((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [step, resendTimer]);

  const cleanPhone = phone.replace(/\D/g, '');

  const sendOtp = async (e?: React.FormEvent, via?: OtpChannel) => {
    e?.preventDefault();
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setErrorMessage('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await publicApi<OtpSent>('/auth/otp/send', { phone: cleanPhone, purpose: 'login', ...(via ? { channel: via } : {}) });
      setDevOtp(data?.otp ?? ''); // only present when the API runs locally in development
      setChannel(data?.channel ?? 'sms');
      setChannels(data?.channels ?? []);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setResendTimer(30);
      setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not send the OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length > 1) {
      // Pasted the whole code
      const next = digits.slice(0, 6).padEnd(6, ' ').split('').map((c) => c.trim());
      setOtpDigits(next);
      otpInputRefs.current[Math.min(5, digits.length - 1)]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[index] = digits;
    setOtpDigits(next);
    if (digits && index < 5) otpInputRefs.current[index + 1]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) otpInputRefs.current[index - 1]?.focus();
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const otp = otpDigits.join('');
    if (otp.length !== 6) {
      setErrorMessage('Please enter the complete 6-digit OTP.');
      return;
    }
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await publicApi('/auth/otp/verify', { phone: cleanPhone, otp, purpose: 'login' });
      saveSession(data);
      router.push(homeFor(data.user));
    } catch (err: any) {
      setErrorMessage(err.message || 'Verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const exploreDemo = () => {
    startDemo();
    router.push('/dashboard');
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-gradient-to-b from-brand-200/50 via-indigo-100/30 to-transparent blur-3xl pointer-events-none -z-10" />

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <Link href="/" className="inline-flex items-center gap-2.5 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-700 to-brand-900 flex items-center justify-center text-white shadow-md shadow-brand-700/20 group-hover:scale-105 transition-transform">
            <RefreshCw className="w-5 h-5" />
          </div>
          <span className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-brand-950 via-brand-900 to-brand-700 bg-clip-text text-transparent">
            Collect<span className="text-brand-600">Flow</span>
          </span>
        </Link>
        <p className="mt-2 text-sm text-slate-500 font-medium">Sign in with your mobile number</p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-2xl shadow-slate-200/80 rounded-3xl border border-slate-200/90 space-y-6">
          {errorMessage && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {step === 'phone' ? (
            <form onSubmit={sendOtp} className="space-y-5">
              <div>
                <label htmlFor="phone" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Mobile number
                </label>
                <div className="relative rounded-xl border border-slate-300 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-500/20 bg-white transition-all overflow-hidden flex items-center">
                  <div className="flex items-center gap-1 pl-3.5 pr-2 py-3 bg-slate-50 border-r border-slate-200 text-slate-600 text-sm font-bold">
                    <span>🇮🇳</span>
                    <span>+91</span>
                  </div>
                  <input
                    id="phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="98765 43210"
                    maxLength={10}
                    className="w-full px-3.5 py-3 text-slate-900 placeholder:text-slate-400 font-medium text-base focus:outline-none"
                    required
                    autoFocus
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1.5">We&apos;ll send a 6-digit code on WhatsApp (or by SMS).</p>
              </div>

              <button
                type="submit"
                disabled={loading || cleanPhone.length !== 10}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-brand-600/25 transition-all"
              >
                {loading ? <><RefreshCw className="w-4 h-4 animate-spin" /> Sending OTP…</> : <>Get OTP <ArrowRight className="w-4 h-4" /></>}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Enter the 6-digit code</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {channel === 'whatsapp' ? (
                      <span className="inline-flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> Sent on WhatsApp to +91 {phone}</span>
                    ) : (
                      <>Sent by SMS to +91 {phone}</>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setStep('phone'); setErrorMessage(''); setDevOtp(''); }}
                  className="text-xs font-semibold text-brand-600 hover:underline flex items-center gap-1"
                >
                  <ArrowLeft className="w-3 h-3" /> Change number
                </button>
              </div>

              {devOtp && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  Local development only: your code is <strong className="font-mono">{devOtp}</strong>
                </div>
              )}

              <div className="flex justify-between gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => { otpInputRefs.current[idx] = el; }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Digit ${idx + 1}`}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    className="w-12 h-14 text-center text-xl font-extrabold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 focus:outline-none transition-all font-mono"
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={loading || otpDigits.join('').length !== 6}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-brand-600/25 transition-all"
              >
                {loading ? <><RefreshCw className="w-4 h-4 animate-spin" /> Verifying…</> : <><KeyRound className="w-4 h-4" /> Verify &amp; sign in</>}
              </button>

              <div className="text-center text-xs text-slate-500 pt-1">
                {resendTimer <= 0 ? (
                  <button type="button" onClick={() => sendOtp()} disabled={loading} className="font-bold text-brand-600 hover:underline">
                    Resend OTP
                  </button>
                ) : (
                  <span>Resend code in <strong className="font-mono text-slate-700">{resendTimer}s</strong></span>
                )}
                <OtherChannel current={channel} channels={channels} loading={loading} onPick={(c) => sendOtp(undefined, c)} />
              </div>
            </form>
          )}

          <div className="pt-4 border-t border-slate-100 space-y-3 text-center">
            <p className="text-sm text-slate-500">
              New business?{' '}
              <Link href="/register" className="font-bold text-brand-600 hover:underline">Create a free account →</Link>
            </p>
            <button
              type="button"
              onClick={exploreDemo}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 hover:bg-amber-50 text-sm font-semibold text-amber-900"
            >
              <Sparkles className="w-4 h-4 text-amber-600" /> Explore the demo (sample data, no sign-in)
            </button>
          </div>
        </div>

        <div className="mt-6 text-center flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Paying a business? Use the link they sent you on WhatsApp.</span>
        </div>
      </div>
    </div>
  );
}
