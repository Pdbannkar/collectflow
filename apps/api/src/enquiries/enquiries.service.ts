import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import axios from 'axios';
import { PrismaService } from '../common/prisma/prisma.service';
import { ENQUIRY_PROMPT, FALLBACK_REPLY, REPLY_SCHEMA, START_REPLY, STOP_REPLY, TEXT_ONLY_REPLY } from './knowledge';

export const ENQUIRY_STATUSES = ['NEW', 'CONTACTED', 'CLOSED'];

const DAY = 24 * 60 * 60 * 1000;
/** Replies one person can get in 24 hours, so nobody can run up the AI bill. */
const PER_PERSON = 30;
/** Meta retries webhooks for days. Older messages are saved for the team but not answered by the bot. */
const TOO_OLD = 60 * 60 * 1000;

interface BotAnswer { reply: string; name: string; interest: string; summary: string; needs_human: boolean }

/**
 * Answers people who message our WhatsApp number and keeps their enquiry for the team.
 * Off unless ENQUIRY_BOT=on. Needs ANTHROPIC_API_KEY, WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID.
 * Optional: ENQUIRY_BOT_MODEL, ENQUIRY_BOT_DAILY_LIMIT (AI replies to everyone in 24 hours, default 300).
 */
@Injectable()
export class EnquiriesService {
  private readonly logger = new Logger('EnquiryBot');
  private client: Anthropic | null = null;
  /** One conversation at a time, so replies never overtake each other. */
  private queue = new Map<string, Promise<void>>();

  constructor(private prisma: PrismaService, private cfg: ConfigService) {}

  private env(key: string) {
    return this.cfg.get<string>(key)?.trim() || '';
  }

  get enabled() {
    return this.env('ENQUIRY_BOT').toLowerCase() === 'on';
  }

  /** `value` of one "messages" webhook change. Saves new messages, then replies in the background. */
  async receive(value: any): Promise<void> {
    if (!this.enabled || !value?.messages?.length) return;
    // The same Meta app can carry other numbers. Only answer on our own.
    if (String(value.metadata?.phone_number_id) !== this.env('WHATSAPP_PHONE_NUMBER_ID')) return;

    for (const m of value.messages) {
      if (['reaction', 'system', 'unsupported'].includes(m?.type)) continue;
      const phone = String(m?.from ?? '');
      if (!/^\d{8,15}$/.test(phone) || !m.id) {
        this.logger.warn('Message without a phone number was skipped');
        continue;
      }
      const typed = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
      const text = String(typed ?? `[${m.type}]`).slice(0, 2000);
      const profileName = value.contacts?.find((c: any) => c?.wa_id === phone)?.profile?.name;
      const sentAt = new Date(Number(m.timestamp) * 1000 || Date.now());

      const enquiry = await this.prisma.enquiry.upsert({
        where: { phone },
        create: { phone, profileName: profileName ? String(profileName).slice(0, 100) : null, lastMessageAt: sentAt },
        update: {},
      });
      const saved = await this.prisma.enquiryMessage.createMany({
        data: [{ enquiryId: enquiry.id, waMessageId: String(m.id), fromCustomer: true, text }],
        skipDuplicates: true,
      });
      if (!saved.count) continue; // Meta sent it twice
      await this.prisma.enquiry.update({
        where: { id: enquiry.id },
        data: { lastMessageAt: sentAt, ...(enquiry.status === 'NEW' ? {} : { status: 'NEW' }) },
      });
      if (Date.now() - sentAt.getTime() > TOO_OLD) continue;
      this.enqueue(phone, () => this.answer(enquiry.id, phone, String(m.id), typed === undefined));
    }
  }

  private enqueue(phone: string, job: () => Promise<void>) {
    const run = (this.queue.get(phone) ?? Promise.resolve())
      .then(job)
      .catch((e) => this.logger.error(`Could not answer: ${e?.message}`))
      .finally(() => {
        if (this.queue.get(phone) === run) this.queue.delete(phone);
      });
    this.queue.set(phone, run);
  }

  /** Resolves when every reply started so far is finished (used by tests). */
  async idle() {
    while (this.queue.size) await Promise.all(this.queue.values());
  }

  private async answer(enquiryId: string, phone: string, waMessageId: string, notText: boolean) {
    const recent = await this.prisma.enquiryMessage.findMany({ where: { enquiryId }, orderBy: { createdAt: 'desc' }, take: 20 });
    // Several quick messages get one reply, written after the last of them.
    if (recent.find((r) => r.fromCustomer)?.waMessageId !== waMessageId) return;
    const enquiry = await this.prisma.enquiry.findUnique({ where: { id: enquiryId } });
    if (!enquiry) return;

    const word = recent[0].text.trim().toUpperCase();
    if (word === 'STOP' || (word === 'START' && enquiry.botStopped)) {
      const stop = word === 'STOP';
      await this.prisma.enquiry.update({ where: { id: enquiryId }, data: { botStopped: stop } });
      return this.send(enquiryId, phone, stop ? STOP_REPLY : START_REPLY);
    }
    if (enquiry.botStopped) return;

    const since = new Date(Date.now() - DAY);
    const [mine, all] = await Promise.all([
      this.prisma.enquiryMessage.count({ where: { enquiryId, fromCustomer: false, createdAt: { gt: since } } }),
      this.prisma.enquiryMessage.count({ where: { fromCustomer: false, createdAt: { gt: since } } }),
    ]);
    if (mine >= PER_PERSON) return this.flag(enquiryId);
    if (notText) return this.send(enquiryId, phone, TEXT_ONLY_REPLY);

    const limit = Number(this.env('ENQUIRY_BOT_DAILY_LIMIT')) || 300;
    const history = recent.reverse();
    const answer = all < limit ? await this.ask(history.slice(history.findIndex((r) => r.fromCustomer))) : null;
    if (!answer) {
      await this.flag(enquiryId);
      // Say "the team will reply" once, not after every message.
      if (history.filter((r) => !r.fromCustomer).pop()?.text !== FALLBACK_REPLY) await this.send(enquiryId, phone, FALLBACK_REPLY);
      return;
    }
    await this.prisma.enquiry.update({
      where: { id: enquiryId },
      data: {
        name: answer.name.slice(0, 100) || enquiry.name,
        interest: answer.interest.slice(0, 200) || enquiry.interest,
        summary: answer.summary.slice(0, 1000) || enquiry.summary,
        needsHuman: enquiry.needsHuman || answer.needs_human,
      },
    });
    await this.send(enquiryId, phone, answer.reply);
  }

  private flag(id: string) {
    return this.prisma.enquiry.update({ where: { id }, data: { needsHuman: true } }).then(() => undefined);
  }

  /** The AI's answer, or null when it could not give a usable one. */
  private async ask(history: { fromCustomer: boolean; text: string }[]): Promise<BotAnswer | null> {
    const apiKey = this.env('ANTHROPIC_API_KEY');
    if (!apiKey) {
      this.logger.error('ENQUIRY_BOT is on but ANTHROPIC_API_KEY is not set');
      return null;
    }
    this.client ??= new Anthropic({ apiKey, timeout: 40_000, maxRetries: 1 });
    const model = this.env('ENQUIRY_BOT_MODEL') || 'claude-opus-5-6';
    try {
      const r = await this.client.beta.messages.create({
        model,
        max_tokens: 4000,
        system: [{ type: 'text', text: ENQUIRY_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: history.map((m) => ({ role: m.fromCustomer ? ('user' as const) : ('assistant' as const), content: m.text })),
        output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA as any } },
        // If a safety filter declines by mistake, another model answers. Haiku does not support this.
        ...(model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      });
      this.logger.log(`Answered with ${r.model}: ${r.usage.input_tokens} in, ${r.usage.output_tokens} out`);
      if (r.stop_reason !== 'end_turn') {
        this.logger.warn(`No usable answer: ${r.stop_reason}`);
        return null;
      }
      const a = JSON.parse(r.content.map((b) => (b.type === 'text' ? b.text : '')).join(''));
      const ok = ['reply', 'name', 'interest', 'summary'].every((k) => typeof a?.[k] === 'string') && typeof a.needs_human === 'boolean';
      return ok && a.reply.trim() ? a : null;
    } catch (e: any) {
      if (e instanceof Anthropic.AuthenticationError) this.logger.error('ANTHROPIC_API_KEY was refused');
      else if (e instanceof Anthropic.RateLimitError) this.logger.warn('Claude API rate limit reached');
      else if (e instanceof Anthropic.APIError) this.logger.error(`Claude API error ${e.status ?? ''} ${e.message}`);
      else this.logger.error(`Unreadable answer: ${e?.message}`);
      return null;
    }
  }

  /** A free-form reply. WhatsApp allows it for 24 hours after the person's last message. */
  private async send(enquiryId: string, phone: string, text: string) {
    const body = text.trim().slice(0, 4000);
    const version = this.env('WHATSAPP_API_VERSION') || 'v21.0';
    try {
      const r = await axios.post(
        `https://graph.facebook.com/${version}/${this.env('WHATSAPP_PHONE_NUMBER_ID')}/messages`,
        { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body, preview_url: false } },
        { headers: { Authorization: `Bearer ${this.env('WHATSAPP_TOKEN')}` }, timeout: 10_000 },
      );
      await this.prisma.enquiryMessage.create({
        data: { enquiryId, fromCustomer: false, text: body, waMessageId: r.data?.messages?.[0]?.id ?? null },
      });
    } catch (e: any) {
      const err = e?.response?.data?.error;
      this.logger.error(`Reply was not sent: ${err ? `${err.code} ${err.message}` : e?.message}`);
      await this.flag(enquiryId);
    }
  }

  // ─── Super admin ───────────────────────────────────────────────────────
  list(status?: string) {
    return this.prisma.enquiry.findMany({
      where: status ? { status } : {},
      orderBy: [{ needsHuman: 'desc' }, { lastMessageAt: 'desc' }],
      take: 100,
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 40 } },
    });
  }

  async setStatus(id: string, status: string) {
    const r = await this.prisma.enquiry.updateMany({ where: { id }, data: { status, ...(status === 'NEW' ? {} : { needsHuman: false }) } });
    if (!r.count) throw new NotFoundException('Enquiry not found');
    return { id, status };
  }
}
