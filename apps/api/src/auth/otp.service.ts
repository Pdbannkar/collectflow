import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import axios from 'axios';

/**
 * Generates, hashes and delivers login OTPs.
 *
 * SMS_PROVIDER:
 *   - "msg91"   → sends through MSG91 (needs MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID)
 *   - "console" → prints the OTP to the server log; refused when NODE_ENV=production
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  constructor(private cfg: ConfigService) {}

  private get isProduction() {
    return this.cfg.get('NODE_ENV') === 'production';
  }

  /** Cryptographically random 6-digit code. */
  generateOtp(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  /** OTPs are stored only as a keyed hash, never in plain text. */
  hash(phone: string, otp: string): string {
    const pepper = this.cfg.get<string>('OTP_PEPPER') || this.cfg.get<string>('JWT_SECRET') || 'dev-only-pepper';
    return createHmac('sha256', pepper).update(`${phone}:${otp}`).digest('hex');
  }

  matches(phone: string, otp: string, storedHash: string): boolean {
    const a = Buffer.from(this.hash(phone, otp));
    const b = Buffer.from(storedHash);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** True when the OTP may be shown in the API response (local development only). */
  get exposeInResponse(): boolean {
    return !this.isProduction && this.provider === 'console';
  }

  private get provider(): 'msg91' | 'console' | 'none' {
    const p = (this.cfg.get<string>('SMS_PROVIDER') || '').toLowerCase();
    if (p === 'msg91') return 'msg91';
    if (p === 'console' || (!p && !this.isProduction)) return 'console';
    return 'none';
  }

  /** Throws if the OTP cannot actually be delivered, so we never pretend it was sent. */
  assertCanSend() {
    const p = this.provider;
    if (p === 'none' || (p === 'console' && this.isProduction)) {
      this.logger.error('SMS provider not configured. Set SMS_PROVIDER=msg91 with MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID.');
      throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    }
    if (p === 'msg91' && (!this.cfg.get('MSG91_AUTH_KEY') || !this.cfg.get('MSG91_OTP_TEMPLATE_ID'))) {
      this.logger.error('MSG91_AUTH_KEY or MSG91_OTP_TEMPLATE_ID is missing.');
      throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    }
  }

  async sendOtp(phone: string, otp: string): Promise<void> {
    this.assertCanSend();
    if (this.provider === 'console') {
      this.logger.log(`[DEV OTP] ${phone} → ${otp}`);
      return;
    }
    // MSG91 OTP API v5 — check the parameters against your MSG91 account docs.
    try {
      const r = await axios.post(
        'https://control.msg91.com/api/v5/otp',
        { otp },
        {
          params: {
            template_id: this.cfg.get('MSG91_OTP_TEMPLATE_ID'),
            mobile: `91${phone}`,
            otp_expiry: this.cfg.get<number>('OTP_EXPIRES_MINUTES', 10),
          },
          headers: { authkey: this.cfg.get<string>('MSG91_AUTH_KEY')!, 'Content-Type': 'application/json' },
          timeout: 10_000,
        },
      );
      if (r.data?.type && r.data.type !== 'success') throw new Error(r.data?.message || 'MSG91 rejected the request');
    } catch (e: any) {
      this.logger.error(`MSG91 send failed: ${e?.message}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
  }
}
