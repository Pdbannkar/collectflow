/**
 * Pluggable WhatsApp sender. WHATSAPP_PROVIDER picks the implementation:
 *   - "meta"    → WhatsApp Cloud API (graph.facebook.com). Needs WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID.
 *   - "console" → logs the message instead of sending (refused in production).
 *   - unset     → messages are logged as SKIPPED.
 * To add Gupshup / Interakt / AiSensy, implement WhatsAppProvider and add it to createWhatsAppProvider().
 */
import { Logger } from '@nestjs/common';
import axios from 'axios';
import type { ConfigService } from '@nestjs/config';

export interface TemplateMessage {
  /** 10-digit Indian mobile number */
  to: string;
  template: string;
  language: string;
  bodyParams: string[];
  /** Dynamic part of the URL button (the status-link token) */
  buttonUrlSuffix?: string;
}

export interface WhatsAppProvider {
  readonly name: string;
  sendTemplate(msg: TemplateMessage): Promise<{ messageId: string | null }>;
}

class MetaCloudProvider implements WhatsAppProvider {
  readonly name = 'meta';
  constructor(private token: string, private phoneNumberId: string, private version: string) {}

  async sendTemplate(msg: TemplateMessage) {
    const components: Record<string, unknown>[] = [
      { type: 'body', parameters: msg.bodyParams.map((text) => ({ type: 'text', text })) },
    ];
    if (msg.buttonUrlSuffix) {
      components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: msg.buttonUrlSuffix }] });
    }
    try {
      const r = await axios.post(
        `https://graph.facebook.com/${this.version}/${this.phoneNumberId}/messages`,
        {
          messaging_product: 'whatsapp',
          to: `91${msg.to}`,
          type: 'template',
          template: { name: msg.template, language: { code: msg.language }, components },
        },
        { headers: { Authorization: `Bearer ${this.token}` }, timeout: 10_000 },
      );
      return { messageId: r.data?.messages?.[0]?.id ?? null };
    } catch (e: any) {
      const err = e?.response?.data?.error;
      throw new Error(err ? `${err.code ?? ''} ${err.message ?? ''} ${err.error_data?.details ?? ''}`.trim() : e?.message);
    }
  }
}

class ConsoleProvider implements WhatsAppProvider {
  readonly name = 'console';
  private logger = new Logger('WhatsApp');
  async sendTemplate(msg: TemplateMessage) {
    this.logger.log(`[DEV WHATSAPP] ${msg.to} ${msg.template} ${JSON.stringify(msg.bodyParams)} button=${msg.buttonUrlSuffix ?? ''}`);
    return { messageId: null };
  }
}

export function createWhatsAppProvider(cfg: ConfigService): WhatsAppProvider | null {
  const p = (cfg.get<string>('WHATSAPP_PROVIDER') || '').trim().replace(/^['"]|['"]$/g, '').toLowerCase();
  const production = cfg.get('NODE_ENV') === 'production';
  if (p === 'meta') {
    const token = cfg.get<string>('WHATSAPP_TOKEN')?.trim();
    const id = cfg.get<string>('WHATSAPP_PHONE_NUMBER_ID')?.trim();
    if (!token || !id) {
      new Logger('WhatsApp').error('WHATSAPP_PROVIDER=meta needs WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID. Messages will be skipped.');
      return null;
    }
    return new MetaCloudProvider(token, id, cfg.get<string>('WHATSAPP_API_VERSION')?.trim() || 'v21.0');
  }
  if (p === 'console' || (!p && !production)) return production ? null : new ConsoleProvider();
  return null;
}
