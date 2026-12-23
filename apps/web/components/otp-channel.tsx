'use client';

import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, MessageSquare, RefreshCw } from 'lucide-react';
import { publicApi } from '@/lib/auth';
import { cn } from '@/lib/utils';

export type OtpChannel = 'whatsapp' | 'sms';

/** Response of POST /auth/otp/send */
interface OtpSent {
  otp?: string; // local development only
}

const RESEND_SECONDS = 30;
const secondsLeft = (sentAt: number) => Math.max(0, RESEND_SECONDS - Math.floor((Date.now() - sentAt) / 1000));

/**
 * Sends login codes on the channel the person picked, and only that one: every message costs a credit.
 * The mobile app (mobile/src/screens/Login.tsx) works the same way.
 */
export function useOtpCode(purpose: 'login' | 'register') {
  const [channel, setChannel] = useState<OtpChannel>('sms');
  const [sending, setSending] = useState<OtpChannel | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [devOtp, setDevOtp] = useState('');
  const last = useRef('');

  /** Throws when the code could not be sent. By then the server has cancelled any earlier code. */
  const send = async (phone: string, via: OtpChannel) => {
    const key = `${phone}:${via}`;
    // Same request again within 30 seconds (e.g. after "Change number"): the code already sent still works.
    if (last.current === key && secondsLeft(sentAt) > 0) return;
    last.current = '';
    setSending(via);
    try {
      const d = await publicApi<OtpSent>('/auth/otp/send', { phone, purpose, channel: via });
      last.current = key;
      setChannel(via);
      setSentAt(Date.now());
      setDevOtp(d?.otp ?? ''); // only present when the API runs locally in development
    } finally {
      setSending(null);
    }
  };
  return { channel, sending, sentAt, devOtp, send };
}

/** "Get the code by": SMS or WhatsApp. */
export function ChannelButtons({ sending, disabled, onPick }: { sending: OtpChannel | null; disabled?: boolean; onPick: (c: OtpChannel) => void }) {
  const base = 'inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed';
  return (
    <div role="group" aria-label="Get the code by">
      <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">Get the code by</p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => onPick('sms')} disabled={disabled || !!sending} className={cn(base, 'bg-brand-600 hover:bg-brand-700')}>
          {sending === 'sms' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />} SMS
        </button>
        <button type="button" onClick={() => onPick('whatsapp')} disabled={disabled || !!sending} className={cn(base, 'bg-emerald-700 hover:bg-emerald-800')}>
          {sending === 'whatsapp' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />} WhatsApp
        </button>
      </div>
    </div>
  );
}

/** Resend, or switch to the other channel, once 30 seconds have passed. */
export function ResendCode({ channel, sentAt, disabled, onPick }: { channel: OtpChannel; sentAt: number; disabled?: boolean; onPick: (c: OtpChannel) => void }) {
  const [left, setLeft] = useState(() => secondsLeft(sentAt));
  useEffect(() => {
    setLeft(secondsLeft(sentAt));
    const t = setInterval(() => setLeft(secondsLeft(sentAt)), 1000);
    return () => clearInterval(t);
  }, [sentAt]);
  if (left > 0) return <p className="text-center text-xs text-slate-500">Didn&apos;t get it? You can ask again in <strong className="font-mono text-slate-700">{left}s</strong></p>;
  const link = 'font-bold text-brand-600 hover:underline disabled:opacity-50';
  return (
    <p className="text-center text-xs text-slate-500">
      Didn&apos;t get it?{' '}
      <button type="button" disabled={disabled} onClick={() => onPick('sms')} className={link}>{channel === 'sms' ? 'Resend SMS' : 'Use SMS'}</button>
      {' · '}
      <button type="button" disabled={disabled} onClick={() => onPick('whatsapp')} className={link}>{channel === 'whatsapp' ? 'Resend on WhatsApp' : 'Use WhatsApp'}</button>
    </p>
  );
}
