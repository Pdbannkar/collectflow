import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import axios from 'axios';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  asksForServices, ENQUIRY_PROMPT, ENQUIRY_PROMPT_NO_PERSONAL, FALLBACK_REPLY, paymentReply, REPLY_SCHEMA, scrub, START_REPLY, STOP_REPLY, TEXT_ONLY_REPLY,
} from './knowledge';

export const ENQUIRY_STATUSES = ['NEW', 'CONTACTED', 'CLOSED'];

const DAY = 24 * 60 * 60 * 1000;
/** Replies one person can get in 24 hours, so nobody can run up the AI bill. */
const PER_PERSON = 30;
/** Meta retries webhooks for days. Older messages are saved for the team but not answered by the bot. */
const TOO_OLD = 60 * 60 * 1000;
/** Someone who got a payment message this recently is probably writing about it. */
const PAYMENT_WINDOW = 30 * DAY;
/** The fixed payment reply is not repeated within this time. */
const PAYMENT_REPLY_AGAIN = 12 * 60 * 60 * 1000;

interface BotAnswer { reply: string; name: string; interest: string; summary: string; needs_human: boolean }

/**
 * Answers people who message our WhatsApp number and keeps their enquiry for the team.
 * Off unless ENQUIRY_BOT=on. Needs WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID and an AI key:
 * GEMINI_API_KEY (Google, has a free plan) or ANTHROPIC_API_KEY (Claude).
 * Optional: ENQUIRY_BOT_MODEL (a gemini-... or claude-... model), ENQUIRY_BOT_DAILY_LIMIT (AI replies to everyone in 24 hours, default 300).
 */
@Injectable()
export class EnquiriesService implements OnModuleInit {
  private readonly logger = new Logger('EnquiryBot');
  private client: Anthropic | null = null;
  /** One conversation at a time, so replies never overtake each other. */
  private queue = new Map<string, Promise<void>>();

  constructor(private prisma: PrismaService, private cfg: ConfigService) {}

  private env(key: string) {
    return this.cfg.get<string>(key)?.trim() || '';
  }

  /** Says in the log how the bot is set up. Only whether a key exists, never the key. */
  onModuleInit() {
    const has = (key: string) => (this.env(key) ? 'yes' : 'NO');
    this.logger.log(
      `Enquiry bot is ${this.enabled ? 'ON' : 'OFF'}; model ${this.env('ENQUIRY_BOT_MODEL') || 'default'}; ` +
        `Gemini key ${has('GEMINI_API_KEY')}; Claude key ${has('ANTHROPIC_API_KEY')}; ` +
        `WhatsApp token ${has('WHATSAPP_TOKEN')}; number ID ${has('WHATSAPP_PHONE_NUMBER_ID')}`,
    );
  }

  get enabled() {
    return this.env('ENQUIRY_BOT').toLowerCase() === 'on';
  }

  /** `value` of one "messages" webhook change. Saves new messages, then replies in the background. */
  async receive(value: any): Promise<void> {
    if (!value?.messages?.length) return;
    if (!this.enabled) {
      this.logger.warn('A message arrived but the bot is off (ENQUIRY_BOT is not "on")');
      return;
    }
    // The same Meta app can carry other numbers. Only answer on our own.
    if (String(value.metadata?.phone_number_id) !== this.env('WHATSAPP_PHONE_NUMBER_ID')) {
      this.logger.log('A message for another WhatsApp number was ignored');
      return;
    }
    this.logger.log(`Received ${value.messages.length} message(s)`);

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

    const payments = await this.paymentMessages(phone);
    const payment = payments.find((p) => Date.now() - p.createdAt.getTime() < PAYMENT_WINDOW);
    let servicesFrom: Date | undefined;
    if (payment) {
      const after = await this.prisma.enquiryMessage.findMany({
        where: { enquiryId, fromCustomer: true, createdAt: { gt: payment.createdAt } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      servicesFrom = after.find((r) => asksForServices(r.text))?.createdAt;
      if (!servicesFrom) return this.answerPayment(enquiry, phone, payment.business?.name || 'the business named in it', recent);
    }
    if (notText) return this.send(enquiryId, phone, TEXT_ONLY_REPLY);

    const limit = Number(this.env('ENQUIRY_BOT_DAILY_LIMIT')) || 300;
    // What they wrote about a payment stays out of the services chat, so the AI never sees it. Earlier enquiries stay in.
    const switches = recent.filter((r) => r.fromCustomer && asksForServices(r.text));
    const aboutPayment = (r: { createdAt: Date }) => {
      if (servicesFrom && r.createdAt >= servicesFrom) return false;
      const before = payments.find((p) => p.createdAt < r.createdAt);
      return !!before && !switches.some((s) => s.createdAt > before.createdAt && s.createdAt <= r.createdAt);
    };
    const history = recent.filter((r) => !aboutPayment(r)).reverse();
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
        name: answer.name.slice(0, 100) || enquiry.name || this.formName(history),
        interest: answer.interest.slice(0, 200) || enquiry.interest,
        summary: answer.summary.slice(0, 1000) || enquiry.summary,
        needsHuman: enquiry.needsHuman || answer.needs_human,
      },
    });
    await this.send(enquiryId, phone, answer.reply);
  }

  /** The latest payment messages this person got from us on WhatsApp, newest first. */
  private paymentMessages(phone: string) {
    return this.prisma.notification.findMany({
      where: {
        channel: 'WHATSAPP',
        recipient: { endsWith: phone.slice(-10) },
        status: { in: ['SENT', 'DELIVERED', 'READ'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { createdAt: true, business: { select: { name: true } } },
    });
  }

  /** Points a payer to the business. No AI. If they write again soon, the team sees it instead of a repeated reply. */
  private async answerPayment(
    enquiry: { id: string; interest: string | null; summary: string | null },
    phone: string,
    business: string,
    recent: { fromCustomer: boolean; text: string; createdAt: Date }[],
  ) {
    const reply = paymentReply(business);
    const last = recent.find((r) => !r.fromCustomer);
    const again = last?.text === reply && Date.now() - new Date(last.createdAt).getTime() < PAYMENT_REPLY_AGAIN;
    await this.prisma.enquiry.update({
      where: { id: enquiry.id },
      data: {
        interest: enquiry.interest || 'Payment question',
        summary: enquiry.summary || `Replied to a payment message from ${business}.`,
        ...(again ? { needsHuman: true } : {}),
      },
    });
    if (!again) await this.send(enquiry.id, phone, reply);
  }

  private flag(id: string) {
    return this.prisma.enquiry.update({ where: { id }, data: { needsHuman: true } }).then(() => undefined);
  }

  /** The name typed in the website form, which arrives as a "Name: ..." line. */
  private formName(history: { fromCustomer: boolean; text: string }[]) {
    for (const m of history) {
      const name = m.fromCustomer && /^Website enquiry:/.test(m.text) && /^Name: (.+)$/m.exec(m.text)?.[1].trim();
      if (name) return name.slice(0, 100);
    }
    return null;
  }

  /** The AI's answer, or null when it could not give a usable one. */
  private ask(history: { fromCustomer: boolean; text: string }[]): Promise<BotAnswer | null> {
    const chosen = this.env('ENQUIRY_BOT_MODEL');
    const google = this.env('GEMINI_API_KEY');
    if (chosen.startsWith('gemini')) return this.askGemini(history, chosen, google);
    if (google && !this.env('ANTHROPIC_API_KEY')) return this.askGemini(history, 'gemini-3.5-flash-lite', google);
    return this.askClaude(history, chosen || 'claude-opus-5-6');
  }

  private parse(json: string): BotAnswer | null {
    const a = JSON.parse(json);
    const ok = ['reply', 'name', 'interest', 'summary'].every((k) => typeof a?.[k] === 'string') && typeof a.needs_human === 'boolean';
    return ok && a.reply.trim() ? a : null;
  }

  /** Google Gemini. Its free plan may use the text, so personal details never leave our server. */
  private async askGemini(history: { fromCustomer: boolean; text: string }[], model: string, key: string): Promise<BotAnswer | null> {
    if (!key) {
      this.logger.error('ENQUIRY_BOT is on but GEMINI_API_KEY is not set');
      return null;
    }
    const body = {
      systemInstruction: { parts: [{ text: ENQUIRY_PROMPT_NO_PERSONAL }] },
      contents: history.map((m) => ({ role: m.fromCustomer ? 'user' : 'model', parts: [{ text: scrub(m.text) }] })),
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: REPLY_SCHEMA, maxOutputTokens: 4000 },
    };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    for (let attempt = 1; ; attempt++) {
      try {
        const { data } = await axios.post(url, body, { headers: { 'x-goog-api-key': key }, timeout: 30_000 });
        const c = data?.candidates?.[0];
        const used = data?.usageMetadata;
        this.logger.log(`Answered with ${model}: ${used?.promptTokenCount} in, ${used?.candidatesTokenCount} out`);
        if (c?.finishReason !== 'STOP') {
          this.logger.warn(`No usable answer: ${c?.finishReason ?? data?.promptFeedback?.blockReason ?? 'empty'}`);
          return null;
        }
        return this.parse((c.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join(''));
      } catch (e: any) {
        const status = e?.response?.status;
        if (attempt === 1 && (status === 429 || status >= 500)) {
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }
        if (status === 429) this.logger.warn('Gemini limit reached for now');
        else this.logger.error(`Gemini error ${status ?? ''} ${String(e?.response?.data?.error?.message ?? e?.message).slice(0, 300)}`);
        return null;
      }
    }
  }

  private async askClaude(history: { fromCustomer: boolean; text: string }[], model: string): Promise<BotAnswer | null> {
    const apiKey = this.env('ANTHROPIC_API_KEY');
    if (!apiKey) {
      this.logger.error('ENQUIRY_BOT is on but ANTHROPIC_API_KEY is not set');
      return null;
    }
    this.client ??= new Anthropic({ apiKey, timeout: 40_000, maxRetries: 1 });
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
      return this.parse(r.content.map((b) => (b.type === 'text' ? b.text : '')).join(''));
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
