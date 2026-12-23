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

/** Response of POST /auth/whatsapp/start: the message the person sends to our own WhatsApp number. */
export interface WaRequest { request: string; number: string; text: string; expiresIn: number }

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

  /** Sign in by sending us a WhatsApp message. Null when the server has it switched off: use a code instead. */
  const startWhatsApp = async (phone: string): Promise<WaRequest | null> => {
    setSending('whatsapp');
    try {
      const d = await publicApi<WaRequest & { enabled: boolean }>('/auth/whatsapp/start', { phone, purpose });
      return d.enabled ? d : null;
    } catch (e: any) {
      if (e?.status === 404) return null; // server not updated yet
      throw e;
    } finally {
      setSending(null);
    }
  };
  return { channel, sending, sentAt, devOtp, send, startWhatsApp };
}

/** "Send this message on WhatsApp", then waits until it arrives and hands over the session. */
export function WhatsAppSignIn({ wa, phone, onDone, onSms, onBack }: { wa: WaRequest; phone: string; onDone: (session: any) => void; onSms: () => void; onBack: () => void }) {
  const link = `https://wa.me/${wa.number}?text=${encodeURIComponent(wa.text)}`;
  const [qr, setQr] = useState('');
  const [opened, setOpened] = useState(false);
  const [problem, setProblem] = useState('');
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let live = true;
    import('qrcode').then((q) => q.toDataURL(link, { margin: 1, width: 176 })).then((d) => live && setQr(d)).catch(() => undefined);
    return () => { live = false; };
  }, [link]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let live = true;
    const until = Date.now() + wa.expiresIn * 1000;
    const check = async () => {
      try {
        const d = await publicApi('/auth/whatsapp/check', { request: wa.request });
        if (!live) return;
        if (d.status === 'ok') return done.current(d);
        if (d.status === 'expired') return setProblem('This message has expired. Please start again.');
      } catch (e: any) {
        if (!live) return;
        if (e?.status >= 400 && e.status < 500 && e.status !== 429) return setProblem(e.message);
        // Network trouble or a sleeping server: keep trying.
      }
      if (Date.now() > until) return setProblem('This message has expired. Please start again.');
      timer = setTimeout(check, 3000);
    };
    timer = setTimeout(check, 3000);
    return () => { live = false; clearTimeout(timer); };
  }, [wa]);

  if (problem) {
    return (
      <div className="space-y-4 text-center">
        <p role="alert" className="text-sm text-rose-700">{problem}</p>
        <button type="button" onClick={onBack} className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold">Start again</button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Send us one WhatsApp message</h3>
        <p className="text-xs text-slate-600 mt-1">The message is already typed. Send it from the WhatsApp on <strong>+91 {phone}</strong>, then come back here.</p>
      </div>
      <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800">
        <MessageCircle className="w-4 h-4" /> Open WhatsApp
      </a>
      {qr && (
        <div className="hidden sm:flex items-center gap-4 rounded-xl border border-slate-200 p-3">
          <img src={qr} alt="QR code that opens the WhatsApp message" width={112} height={112} />
          <p className="text-xs text-slate-600">On a computer? Scan this with your phone&apos;s camera, then send the message.</p>
        </div>
      )}
      <p role="status" className="text-xs text-slate-600 inline-flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5 animate-spin" /> {opened ? 'Waiting for your message. You will be signed in automatically.' : 'You will be signed in as soon as the message arrives.'}</p>
      <div className="flex items-center justify-between text-xs font-semibold">
        <button type="button" onClick={onBack} className="text-brand-600 hover:underline">Change number</button>
        <button type="button" onClick={onSms} className="text-brand-600 hover:underline">Get a code by SMS instead</button>
      </div>
    </div>
  );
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
