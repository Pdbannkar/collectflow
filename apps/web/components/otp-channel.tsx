'use client';

import React from 'react';

export type OtpChannel = 'whatsapp' | 'sms';

/** Response of POST /auth/otp/send */
export interface OtpSent {
  message?: string;
  channel?: OtpChannel;
  /** Channels the server can use, for "get the code another way" */
  channels?: OtpChannel[];
  expiresIn?: number;
  otp?: string; // local development only
}

/**
 * "Get the code by SMS instead" (or on WhatsApp instead). WhatsApp can accept a message for a number
 * that has no WhatsApp, so the other way is always offered right away.
 */
export function OtherChannel({
  current, channels, loading, onPick,
}: { current: OtpChannel; channels: OtpChannel[]; loading: boolean; onPick: (c: OtpChannel) => void }) {
  const other = channels.find((c) => c !== current);
  if (!other) return null;
  return (
    <div className="mt-2">
      <button type="button" onClick={() => onPick(other)} disabled={loading} className="font-semibold text-slate-600 hover:text-brand-700 hover:underline disabled:opacity-50">
        {other === 'sms' ? "Didn't get it on WhatsApp? Get the code by SMS" : 'Get the code on WhatsApp instead'}
      </button>
    </div>
  );
}
