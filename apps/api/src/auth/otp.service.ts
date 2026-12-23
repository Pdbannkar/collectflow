import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import axios from 'axios';
import { createWhatsAppProvider, WhatsAppProvider } from '../notifications/whatsapp/whatsapp.provider';

export type OtpChannel = 'whatsapp' | 'sms';

/**
 * Generates, hashes and delivers login OTPs, on WhatsApp and/or SMS.
 *
 * OTP_CHANNEL:
 *   - "whatsapp_then_sms" (default when WhatsApp is set up) → WhatsApp first, SMS if WhatsApp fails
 *   - "whatsapp"          → WhatsApp only
 *   - "sms"               → SMS only (default when WhatsApp is not set up)
 * WhatsApp needs WHATSAPP_PROVIDER=meta (see whatsapp.provider.ts) and an approved Authentication
 * template with a "Copy code" button, named in WHATSAPP_OTP_TEMPLATE (default cf_login_otp).
 * The user can also ask for the other channel (channel "sms" / "whatsapp" on /auth/otp/send).
 *
 * WHATSAPP_OTP_VIA=apitxt sends WhatsApp codes through APITxT instead (needs APITXT_AUTH_KEY).
 *
 * SMS_PROVIDER:
 *   - "apitxt"  → APITxT OTP API (needs APITXT_AUTH_KEY; APITxT's own sender, no DLT of your own)
 *   - "infobip" → sends through Infobip (needs INFOBIP_BASE_URL, INFOBIP_API_KEY, INFOBIP_SENDER,
 *                 and for India the DLT ids INFOBIP_DLT_ENTITY_ID + INFOBIP_DLT_TEMPLATE_ID)
 *   - "msg91"   → sends through MSG91 (needs MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID)
 *   - "renflair"→ sends through Renflair's OTP SMS API (needs RENFLAIR_API_KEY; Renflair uses its own
 *                 approved sender and template, so no DLT registration of your own)
 *   - "console" → prints the OTP to the server log; refused when NODE_ENV=production
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly whatsapp: WhatsAppProvider | null;

  constructor(private cfg: ConfigService) {
    // Only when WHATSAPP_PROVIDER is set explicitly, so local dev keeps the SMS console flow.
    this.whatsapp = cfg.get<string>('WHATSAPP_PROVIDER')?.trim() ? createWhatsAppProvider(cfg) : null;
  }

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
  exposeInResponse(channel: OtpChannel): boolean {
    if (this.isProduction) return false;
    return channel === 'sms' ? this.provider === 'console' : this.whatsapp?.name === 'console';
  }

  /** WHATSAPP_OTP_VIA=apitxt: WhatsApp codes go through APITxT (its own WhatsApp number unless a template is set). */
  private get waViaApitxt() {
    const v = (this.cfg.get<string>('WHATSAPP_OTP_VIA') || '').trim().replace(/^['"]|['"]$/g, '').toLowerCase();
    return v === 'apitxt' && !!this.cfg.get<string>('APITXT_AUTH_KEY')?.trim();
  }

  /**
   * WHATSAPP_LOGIN_NUMBER (country code + number, digits only): our own WhatsApp number. When set, people sign in
   * by sending a ready-typed message to it, so no code is sent and no OTP company is involved.
   */
  get waLoginNumber(): string | null {
    const n = (this.cfg.get<string>('WHATSAPP_LOGIN_NUMBER') || '').replace(/\D/g, '');
    return n.length >= 11 && n.length <= 15 ? n : null;
  }

  private get waReady() {
    return this.waViaApitxt || !!this.whatsapp;
  }

  private get smsReady() {
    const p = this.provider;
    if (p === 'none' || (p === 'console' && this.isProduction)) return false;
    if (p === 'msg91') return !!(this.cfg.get<string>('MSG91_AUTH_KEY')?.trim() && this.cfg.get<string>('MSG91_OTP_TEMPLATE_ID')?.trim());
    if (p === 'renflair') return !!this.cfg.get<string>('RENFLAIR_API_KEY')?.trim();
    if (p === 'apitxt') return !!this.cfg.get<string>('APITXT_AUTH_KEY')?.trim();
    if (p === 'infobip') return ['INFOBIP_BASE_URL', 'INFOBIP_API_KEY', 'INFOBIP_SENDER'].every((k) => !!this.cfg.get(k));
    return true;
  }

  private get mode(): 'whatsapp_then_sms' | 'whatsapp' | 'sms' {
    const m = (this.cfg.get<string>('OTP_CHANNEL') || '').trim().replace(/^['"]|['"]$/g, '').toLowerCase();
    if (m === 'whatsapp' || m === 'sms' || m === 'whatsapp_then_sms') return m;
    return this.waReady ? 'whatsapp_then_sms' : 'sms';
  }

  /** Channels to try, in order, for this request. */
  private plan(requested?: OtpChannel): OtpChannel[] {
    if (requested === 'sms') return this.smsReady ? ['sms'] : [];
    if (requested === 'whatsapp') return this.waReady ? ['whatsapp'] : [];
    const order: OtpChannel[] = this.mode === 'sms' ? ['sms'] : this.mode === 'whatsapp' ? ['whatsapp'] : ['whatsapp', 'sms'];
    return order.filter((c) => (c === 'sms' ? this.smsReady : this.waReady));
  }

  /** Channels the login page may offer for "get the code another way". */
  get available(): OtpChannel[] {
    return (['whatsapp', 'sms'] as OtpChannel[]).filter((c) => (c === 'sms' ? this.smsReady : this.waReady));
  }

  private get provider(): 'infobip' | 'msg91' | 'renflair' | 'apitxt' | 'console' | 'none' {
    // Tolerate stray spaces/quotes from dashboard copy-paste, e.g. ' "Infobip" '.
    const p = (this.cfg.get<string>('SMS_PROVIDER') || '').trim().replace(/^['"]|['"]$/g, '').trim().toLowerCase();
    if (p === 'infobip') return 'infobip';
    if (p === 'msg91') return 'msg91';
    if (p === 'renflair') return 'renflair';
    if (p === 'apitxt') return 'apitxt';
    if (p === 'console' || (!p && !this.isProduction)) return 'console';
    return 'none';
  }

  /** Throws if the OTP cannot actually be delivered, so we never pretend it was sent. */
  assertCanSend(requested?: OtpChannel) {
    if (this.plan(requested).length) return;
    if (requested === 'sms' && this.waReady) {
      throw new ServiceUnavailableException('SMS codes are not available right now. Please get the code on WhatsApp.');
    }
    if (requested === 'whatsapp' && this.smsReady) {
      throw new ServiceUnavailableException('WhatsApp codes are not available right now. Please get the code by SMS.');
    }
    const p = this.provider;
    if (p === 'none' || (p === 'console' && this.isProduction)) {
      // Never echo an unknown value: a secret pasted into the wrong variable would end up in the logs.
      const raw = (this.cfg.get<string>('SMS_PROVIDER') ?? '').trim();
      const shown = !raw
        ? 'not set'
        : /^(renflair|apitxt|msg91|infobip|console|none)$/i.test(raw)
          ? `"${raw}"`
          : `an unrecognised value, ${raw.length} characters long`;
      this.logger.error(
        `SMS provider not configured (SMS_PROVIDER is ${shown}). ` +
          'Set SMS_PROVIDER=apitxt (with APITXT_AUTH_KEY), SMS_PROVIDER=renflair (with RENFLAIR_API_KEY), SMS_PROVIDER=msg91 (with MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID) or SMS_PROVIDER=infobip (with INFOBIP_BASE_URL, INFOBIP_API_KEY, INFOBIP_SENDER).',
      );
      throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    }
    if (p === 'apitxt' && !this.cfg.get<string>('APITXT_AUTH_KEY')?.trim()) {
      this.logger.error('APITxT settings missing: APITXT_AUTH_KEY');
      throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    }
    if (p === 'renflair' && !this.cfg.get<string>('RENFLAIR_API_KEY')?.trim()) {
      this.logger.error('Renflair settings missing: RENFLAIR_API_KEY');
      throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    }
    if (p === 'msg91' && (!this.cfg.get<string>('MSG91_AUTH_KEY')?.trim() || !this.cfg.get<string>('MSG91_OTP_TEMPLATE_ID')?.trim())) {
      const missing = ['MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'].filter((k) => !this.cfg.get<string>(k)?.trim());
      this.logger.error(`MSG91 settings missing: ${missing.join(', ')}`);
      throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    }
    if (p === 'infobip') {
      const missing = ['INFOBIP_BASE_URL', 'INFOBIP_API_KEY', 'INFOBIP_SENDER'].filter((k) => !this.cfg.get(k));
      if (missing.length) {
        this.logger.error(`Infobip settings missing: ${missing.join(', ')}`);
        throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
      }
    }
  }

  /** SMS text. In India it must match the DLT-approved template word for word. */
  private otpText(otp: string) {
    const minutes = this.cfg.get<number>('OTP_EXPIRES_MINUTES', 10);
    const template =
      this.cfg.get<string>('INFOBIP_OTP_TEXT') ||
      '{otp} is your CollectFlow login OTP. It is valid for {minutes} minutes. Do not share it with anyone.';
    return template.replace('{otp}', otp).replace('{minutes}', String(minutes));
  }

  /** Infobip SMS API: POST {base}/sms/2/text/advanced with "Authorization: App <key>". */
  private async sendViaInfobip(phone: string, otp: string) {
    const base = this.cfg.get<string>('INFOBIP_BASE_URL')!.replace(/\/+$/, '').replace(/^(?!https?:\/\/)/, 'https://');
    const entityId = this.cfg.get<string>('INFOBIP_DLT_ENTITY_ID');
    const templateId = this.cfg.get<string>('INFOBIP_DLT_TEMPLATE_ID');
    const message: Record<string, unknown> = {
      destinations: [{ to: `91${phone}` }],
      from: this.cfg.get<string>('INFOBIP_SENDER'),
      text: this.otpText(otp),
      ...(entityId && templateId
        ? { regional: { indiaDlt: { principalEntityId: entityId, contentTemplateId: templateId } } }
        : {}),
    };
    try {
      const r = await axios.post(
        `${base}/sms/2/text/advanced`,
        { messages: [message] },
        {
          headers: {
            Authorization: `App ${this.cfg.get<string>('INFOBIP_API_KEY')}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          timeout: 10_000,
        },
      );
      const status = r.data?.messages?.[0]?.status;
      // Infobip groups: 1 PENDING, 3 DELIVERED are fine; 2 UNDELIVERABLE, 4 EXPIRED, 5 REJECTED are not.
      if (status && ![1, 3].includes(Number(status.groupId))) {
        throw new Error(`${status.groupName}: ${status.description}`);
      }
    } catch (e: any) {
      const detail = e?.response?.data?.requestError?.serviceException?.text || e?.message;
      this.logger.error(`Infobip send failed: ${detail}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
  }

  /**
   * Sends the code on the first channel that works and returns which one was used.
   * WhatsApp accepting a message does not prove delivery (e.g. the number has no WhatsApp),
   * so the login page always offers "Get the code by SMS instead".
   */
  async sendOtp(phone: string, otp: string, requested?: OtpChannel): Promise<OtpChannel> {
    this.assertCanSend(requested);
    const order = this.plan(requested);
    if (!order.length) throw new ServiceUnavailableException('Login by OTP is temporarily unavailable. Please try again later.');
    let lastError: unknown;
    for (const channel of order) {
      try {
        if (channel === 'whatsapp') await this.sendViaWhatsApp(phone, otp);
        else await this.sendSms(phone, otp);
        return channel;
      } catch (e) {
        lastError = e;
        if (channel === 'whatsapp' && order.length > 1) this.logger.warn('WhatsApp OTP failed, trying SMS');
      }
    }
    throw lastError;
  }

  /** WhatsApp Authentication template: body {{1}} is the code, and the "Copy code" button carries it too. */
  private async sendViaWhatsApp(phone: string, otp: string) {
    if (this.waViaApitxt) return this.sendViaApitxt(phone, otp, 'whatsapp');
    try {
      await this.whatsapp!.sendTemplate({
        to: phone,
        template: this.cfg.get<string>('WHATSAPP_OTP_TEMPLATE')?.trim() || 'cf_login_otp',
        language: this.cfg.get<string>('WHATSAPP_OTP_LANG')?.trim() || this.cfg.get<string>('WHATSAPP_TEMPLATE_LANG')?.trim() || 'en',
        bodyParams: [otp],
        buttonUrlSuffix: otp,
      });
    } catch (e: any) {
      this.logger.error(`WhatsApp OTP send failed: ${e?.message}`);
      throw new ServiceUnavailableException('Could not send the code on WhatsApp. Please try SMS.');
    }
  }

  /**
   * APITxT unified OTP API: POST https://apitxt.com/api/sendOTP (form-encoded) with authkey, mobile, otp, channel.
   * With no template, APITxT uses its own approved SMS sender / WhatsApp number. Optional:
   * APITXT_SMS_TEMPLATE_ID (your SMS template), APITXT_WHATSAPP_TEMPLATE + APITXT_PROJECT_REF (your own WABA).
   * The key goes in the POST body, never the URL, so it stays out of logs.
   */
  private async sendViaApitxt(phone: string, otp: string, channel: 'sms' | 'whatsapp') {
    const v = (k: string) => this.cfg.get<string>(k)?.trim() || undefined;
    const form = new URLSearchParams({ authkey: v('APITXT_AUTH_KEY')!, mobile: `91${phone}`, otp, channel, country: '91' });
    if (channel === 'sms' && v('APITXT_SMS_TEMPLATE_ID')) form.set('template_id', v('APITXT_SMS_TEMPLATE_ID')!);
    if (channel === 'whatsapp' && v('APITXT_WHATSAPP_TEMPLATE')) form.set('template_name', v('APITXT_WHATSAPP_TEMPLATE')!);
    if (channel === 'whatsapp' && v('APITXT_PROJECT_REF')) form.set('project_ref_id', v('APITXT_PROJECT_REF')!);
    let body: any;
    try {
      const r = await axios.post('https://apitxt.com/api/sendOTP', form.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        timeout: 10_000,
        responseType: 'text',
        transformResponse: (x) => x,
      });
      try {
        body = JSON.parse(r.data);
      } catch {
        body = { status: 'unparsed', message: String(r.data).slice(0, 200) };
      }
    } catch (e: any) {
      const d = e?.response?.data;
      this.logger.error(`APITxT ${channel} OTP request failed: ${e?.response?.status ?? ''} ${typeof d === 'string' ? d.slice(0, 200) : e?.message}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
    if (String(body?.status).toLowerCase() !== 'success') {
      this.logger.error(`APITxT rejected the ${channel} OTP: ${String(body?.message ?? '').slice(0, 200)}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
    const from =
      channel === 'whatsapp'
        ? form.get('template_name')
          ? `template ${form.get('template_name')}${form.get('project_ref_id') ? ` on ${form.get('project_ref_id')}` : ' (no project ref)'}`
          : "APITxT's default number (APITXT_WHATSAPP_TEMPLATE not set)"
        : form.get('template_id')
          ? `SMS template ${form.get('template_id')}`
          : "APITxT's default SMS sender";
    this.logger.log(`APITxT ${channel} OTP accepted via ${from} (${body?.data?.request_id ?? 'no id'}, cost ${body?.data?.cost ?? '?'})`);
  }

  /**
   * Renflair OTP SMS: GET https://sms.renflair.in/V1.php?API=<key>&PHONE=<10 digits>&OTP=<code>, JSON reply.
   * The key travels in the URL, so the URL is never logged.
   */
  private async sendViaRenflair(phone: string, otp: string) {
    const base = this.cfg.get<string>('RENFLAIR_URL')?.trim() || 'https://sms.renflair.in/V1.php';
    let body: any;
    try {
      const r = await axios.get(base, {
        params: { API: this.cfg.get<string>('RENFLAIR_API_KEY')!.trim(), PHONE: phone, OTP: otp },
        timeout: 10_000,
        // Renflair may answer JSON as text/html: parse it ourselves.
        responseType: 'text',
        transformResponse: (x) => x,
      });
      try {
        body = JSON.parse(r.data);
      } catch {
        body = r.data;
      }
    } catch (e: any) {
      const status = e?.response?.status;
      this.logger.error(`Renflair send failed: ${status ? `HTTP ${status}` : e?.code || 'network error'}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
    // The reply format isn't formally documented, so only clear failure signals count as failure.
    const text = (typeof body === 'string' ? body : JSON.stringify(body ?? '')).slice(0, 300);
    const status = String(body?.status ?? body?.Status ?? body?.return ?? '').toLowerCase();
    const failed =
      body?.error ||
      body?.return === false ||
      ['false', 'failed', 'failure', 'error'].includes(status) ||
      /invalid|insufficient|expired|unauthori[sz]ed|not\s+allowed/i.test(text);
    if (failed) {
      this.logger.error(`Renflair rejected the OTP: ${text.replace(/[A-Za-z0-9]{24,}/g, '***')}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
  }

  private async sendSms(phone: string, otp: string): Promise<void> {
    if (this.provider === 'console') {
      this.logger.log(`[DEV OTP] ${phone} → ${otp}`);
      return;
    }
    if (this.provider === 'infobip') return this.sendViaInfobip(phone, otp);
    if (this.provider === 'renflair') return this.sendViaRenflair(phone, otp);
    if (this.provider === 'apitxt') return this.sendViaApitxt(phone, otp, 'sms');
    // MSG91 Send OTP API v5: POST /api/v5/otp?template_id=&mobile=&otp=&otp_expiry= with an "authkey" header.
    // We generate and verify the OTP ourselves, so our code is passed in `otp` and fills ##OTP## in the
    // MSG91 template (which is linked to your DLT template in the MSG91 panel).
    try {
      const r = await axios.post(
        'https://control.msg91.com/api/v5/otp',
        {},
        {
          params: {
            template_id: this.cfg.get<string>('MSG91_OTP_TEMPLATE_ID')!.trim(),
            mobile: `91${phone}`,
            otp,
            otp_expiry: this.cfg.get<number>('OTP_EXPIRES_MINUTES', 10),
            realTimeResponse: 1,
          },
          headers: { authkey: this.cfg.get<string>('MSG91_AUTH_KEY')!.trim(), 'Content-Type': 'application/json', accept: 'application/json' },
          timeout: 10_000,
        },
      );
      if (r.data?.type !== 'success') throw new Error(r.data?.message || 'MSG91 rejected the request');
    } catch (e: any) {
      const detail = e?.response?.data?.message || e?.message;
      this.logger.error(`MSG91 send failed: ${detail}`);
      throw new ServiceUnavailableException('Could not send the OTP. Please try again in a minute.');
    }
  }
}
