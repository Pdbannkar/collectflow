import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { randomBytes } from 'crypto';
import type { NotificationEvent, NotifStatus, PaymentFrequency, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { MessageContext, renderBody, templateFor } from './whatsapp/templates';
import { createWhatsAppProvider, WhatsAppProvider } from './whatsapp/whatsapp.provider';

/** Events that are sent at most once per instalment, so webhook retries never double-message a customer. */
const ONCE_PER_INSTALMENT: NotificationEvent[] = ['PRE_DEBIT_NOTICE', 'PAYMENT_SUCCESS', 'PAYMENT_OVERDUE'];

const FREQ_TEXT: Record<PaymentFrequency, string> = {
  ONE_TIME: 'one time',
  DAILY: 'every day',
  WEEKLY: 'every week',
  FORTNIGHTLY: 'every 2 weeks',
  MONTHLY: 'every month',
  QUARTERLY: 'every 3 months',
  HALF_YEARLY: 'every 6 months',
  ANNUALLY: 'every year',
  CUSTOM: 'as scheduled',
};

const IST = 'Asia/Kolkata';
export const fmtDate = (d: Date | null | undefined) =>
  d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }) : '';
export const fmtAmount = (n: Prisma.Decimal | number) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const planInclude = { customer: true, business: true } as const;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly whatsapp: WhatsAppProvider | null;

  constructor(private prisma: PrismaService, private cfg: ConfigService) {
    this.whatsapp = createWhatsAppProvider(cfg);
  }

  // ─── Status links ──────────────────────────────────────────────────────
  get appUrl() {
    return (this.cfg.get<string>('APP_URL') || 'http://localhost:3010').replace(/\/+$/, '');
  }

  linkUrl(token: string) {
    return `${this.appUrl}/s/${token}`;
  }

  /** Short link to the AutoPay approval page; the website forwards /m/:token to PayuController.mandate. */
  mandateUrl(token: string) {
    return `${this.appUrl}/m/${token}`;
  }

  /** The plan's current status link, creating one if needed. 128-bit random token, URL safe. */
  async ensureStatusLink(planId: string) {
    const existing = await this.prisma.statusLink.findFirst({ where: { planId, revokedAt: null }, orderBy: { createdAt: 'desc' } });
    if (existing) return existing;
    const plan = await this.prisma.paymentPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan not found');
    return this.prisma.statusLink.create({
      data: { token: randomBytes(16).toString('base64url'), planId, businessId: plan.businessId, customerId: plan.customerId },
    });
  }

  /** Stops the old link working and returns a new one (e.g. if a link was shared by mistake). */
  async rotateStatusLink(planId: string) {
    await this.prisma.statusLink.updateMany({ where: { planId, revokedAt: null }, data: { revokedAt: new Date() } });
    return this.ensureStatusLink(planId);
  }

  /** Throws unless the plan belongs to this business. */
  async assertPlanOwned(planId: string, businessId: string | undefined, isAdmin = false) {
    const plan = await this.prisma.paymentPlan.findUnique({ where: { id: planId }, select: { businessId: true } });
    if (!plan || (!isAdmin && plan.businessId !== businessId)) throw new NotFoundException('Plan not found');
  }

  // ─── Sending ───────────────────────────────────────────────────────────
  private enabled(prefs: Prisma.JsonValue, event: NotificationEvent) {
    const wa = (prefs as any)?.whatsapp;
    return !(wa && wa[event] === false);
  }

  /**
   * Sends one WhatsApp template and logs it in `notifications`.
   * Never throws: a failed message must not break the payment flow that triggered it.
   */
  private async send(opts: {
    event: NotificationEvent;
    plan: Prisma.PaymentPlanGetPayload<{ include: typeof planInclude }>;
    scheduleId?: string;
    ctx: Omit<MessageContext, 'customerName' | 'businessName' | 'planName'>;
    triggeredBy: string;
    force?: boolean;
  }) {
    const { event, plan, scheduleId, triggeredBy } = opts;
    const t = templateFor(event);
    if (!t) return null;
    const manual = triggeredBy !== 'auto';

    if (!manual && !this.enabled(plan.business.notificationPrefs, event)) return null;
    if (!manual && scheduleId && ONCE_PER_INSTALMENT.includes(event)) {
      const already = await this.prisma.notification.findFirst({
        where: { scheduleId, event, channel: 'WHATSAPP', status: { in: ['PENDING', 'SENT', 'DELIVERED', 'READ'] } },
      });
      if (already) return already;
    }

    // The button opens the status page, except on an AutoPay request, where it opens the approval page.
    let button: { suffix: string; url: string };
    if (event === 'MANDATE_REQUESTED') {
      const m = await this.prisma.mandate.findFirst({
        where: { planId: plan.id, method: 'UPI_AUTOPAY', status: { in: ['PENDING', 'AUTHORISATION_REQUESTED'] }, authToken: { not: null } },
        orderBy: { createdAt: 'desc' },
      });
      if (!m?.authToken) return null;
      button = { suffix: m.authToken, url: this.mandateUrl(m.authToken) };
    } else {
      const link = await this.ensureStatusLink(plan.id);
      button = { suffix: link.token, url: this.linkUrl(link.token) };
    }
    const ctx: MessageContext = {
      customerName: plan.customer.fullName.split(' ')[0] || plan.customer.fullName,
      businessName: plan.business.name,
      planName: plan.name,
      ...opts.ctx,
    };
    const params = t.params(ctx);
    const log = await this.prisma.notification.create({
      data: {
        businessId: plan.businessId,
        customerId: plan.customerId,
        planId: plan.id,
        scheduleId,
        event,
        channel: 'WHATSAPP',
        recipient: plan.customer.phone,
        body: `${renderBody(t, params)}\n\n${button.url}`,
        templateName: t.name,
        provider: this.whatsapp?.name ?? 'none',
        triggeredBy,
        status: 'PENDING',
      },
    });

    if (!this.whatsapp) {
      return this.prisma.notification.update({ where: { id: log.id }, data: { status: 'SKIPPED', errorMsg: 'WhatsApp provider not configured' } });
    }
    try {
      const { messageId } = await this.whatsapp.sendTemplate({
        to: plan.customer.phone,
        template: t.name,
        language: this.cfg.get<string>('WHATSAPP_TEMPLATE_LANG') || 'en',
        bodyParams: params,
        buttonUrlSuffix: button.suffix,
      });
      return this.prisma.notification.update({ where: { id: log.id }, data: { status: 'SENT', sentAt: new Date(), providerMessageId: messageId } });
    } catch (e: any) {
      this.logger.error(`WhatsApp ${t.name} to customer ${plan.customerId} failed: ${e?.message}`);
      return this.prisma.notification.update({ where: { id: log.id }, data: { status: 'FAILED', errorMsg: String(e?.message).slice(0, 500) } });
    }
  }

  /** Messages about one instalment: pre-debit notice, success, failure, retry, overdue. */
  async notifySchedule(event: NotificationEvent, scheduleId: string, triggeredBy = 'auto', extra: Partial<MessageContext> = {}) {
    const s = await this.prisma.paymentSchedule.findUnique({ where: { id: scheduleId }, include: { plan: { include: planInclude } } });
    if (!s) throw new NotFoundException('Instalment not found');
    const ref = `${s.plan.customer.referenceId || s.plan.id.slice(-6).toUpperCase()}/${s.instalmentNo}`;
    return this.send({
      event,
      plan: s.plan,
      scheduleId,
      triggeredBy,
      ctx: {
        amount: fmtAmount(Number(s.amount) + Number(s.lateFee)),
        dueDate: fmtDate(s.dueDate),
        ref,
        reason: s.failureReason ?? undefined,
        retryDate: fmtDate(s.nextRetryAt),
        paidOn: fmtDate(s.paidAt),
        paidBy: s.paidVia === 'UPI_AUTOPAY' ? 'UPI AutoPay' : s.paidMode || 'Payment link',
        ...extra,
      },
    });
  }

  /** Messages about the plan as a whole: mandate requested / active / paused / cancelled, or "here is your status link". */
  async notifyPlan(event: NotificationEvent, planId: string, triggeredBy = 'auto') {
    const plan = await this.prisma.paymentPlan.findUnique({ where: { id: planId }, include: planInclude });
    if (!plan) throw new NotFoundException('Plan not found');
    const next = await this.prisma.paymentSchedule.findFirst({
      where: { planId, status: { notIn: ['PAID', 'CANCELLED', 'SKIPPED'] } },
      orderBy: { dueDate: 'asc' },
    });
    return this.send({
      event,
      plan,
      triggeredBy,
      ctx: { amount: fmtAmount(plan.instalmentAmount), frequency: FREQ_TEXT[plan.frequency], firstDebit: fmtDate(next?.dueDate ?? plan.startDate) },
    });
  }

  /**
   * Call this from the payment-gateway webhook after a debit result is saved on the instalment
   * (status, failureReason, nextRetryAt, paidAt, paidVia). It picks the right customer message.
   */
  async onDebitResult(scheduleId: string, ok: boolean) {
    if (ok) return this.notifySchedule('PAYMENT_SUCCESS', scheduleId);
    const s = await this.prisma.paymentSchedule.findUnique({ where: { id: scheduleId } });
    if (!s) return null;
    if (s.status === 'OVERDUE') return this.notifySchedule('PAYMENT_OVERDUE', scheduleId);
    // One "failed" message per day per instalment, not one per retry: each WhatsApp message costs money.
    const today = new Date(this.tomorrowIST().start.getTime() - 86_400_000);
    const sentToday = await this.prisma.notification.findFirst({
      where: { scheduleId, event: 'PAYMENT_FAILED', createdAt: { gte: today }, status: { not: 'FAILED' } },
    });
    if (sentToday) return sentToday;
    return this.notifySchedule('PAYMENT_FAILED', scheduleId);
  }

  // ─── Scheduled jobs ────────────────────────────────────────────────────
  /**
   * Pre-debit notices for AutoPay instalments due tomorrow (IST), plus "retry scheduled" notices for
   * past-due instalments whose next retry is tomorrow. Runs at 10:00 IST, and can also be triggered by an
   * outside scheduler (POST /notifications/cron/daily) because free hosting may be asleep at 10:00.
   * Safe to run many times: each instalment is claimed before it is messaged.
   */
  @Cron('0 10 * * *', { timeZone: IST })
  async dailyNotices() {
    const { start, end } = this.tomorrowIST();
    let preDebit = 0;
    let retries = 0;

    const due = await this.prisma.paymentSchedule.findMany({
      where: {
        dueDate: { gte: start, lt: end },
        preDebitNotifiedAt: null,
        status: { in: ['PENDING', 'DUE'] },
        plan: { status: 'ACTIVE', requiresMandate: true, mandates: { some: { status: 'ACTIVE' } } },
      },
      select: { id: true },
      take: 500,
    });
    for (const { id } of due) {
      const claimed = await this.prisma.paymentSchedule.updateMany({
        where: { id, preDebitNotifiedAt: null },
        data: { preDebitNotifiedAt: new Date(), status: 'NOTIFIED' },
      });
      if (claimed.count) {
        await this.notifySchedule('PRE_DEBIT_NOTICE', id);
        preDebit++;
      }
    }

    const retry = await this.prisma.paymentSchedule.findMany({
      where: { status: 'RETRY_SCHEDULED', nextRetryAt: { gte: start, lt: end }, dueDate: { lt: start } },
      select: { id: true, nextRetryAt: true },
      take: 500,
    });
    for (const s of retry) {
      const sent = await this.prisma.notification.findFirst({
        where: { scheduleId: s.id, event: 'RETRY_SCHEDULED', createdAt: { gte: new Date(Date.now() - 20 * 3600_000) } },
      });
      if (!sent) {
        await this.notifySchedule('RETRY_SCHEDULED', s.id);
        retries++;
      }
    }
    this.logger.log(`Daily notices: ${preDebit} pre-debit, ${retries} retry-scheduled`);
    return { preDebit, retries };
  }

  private tomorrowIST() {
    // IST midnight = 18:30 UTC of the previous day
    const nowIst = new Date(Date.now() + 5.5 * 3600_000);
    const startIst = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + 1);
    const start = new Date(startIst - 5.5 * 3600_000);
    return { start, end: new Date(start.getTime() + 86_400_000) };
  }

  // ─── Delivery receipts from the WhatsApp provider ──────────────────────
  async applyDeliveryStatus(messageId: string, status: string, at: Date, error?: string) {
    const rank: Record<string, number> = { PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3, FAILED: 4 };
    const next = ({ sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' } as Record<string, NotifStatus>)[status];
    if (!next) return;
    const n = await this.prisma.notification.findUnique({ where: { providerMessageId: messageId } });
    if (!n || rank[next] <= (rank[n.status] ?? 0)) return; // webhooks can arrive out of order
    await this.prisma.notification.update({
      where: { id: n.id },
      data: {
        status: next,
        ...(next === 'DELIVERED' ? { deliveredAt: at } : {}),
        ...(next === 'READ' ? { readAt: at, deliveredAt: n.deliveredAt ?? at } : {}),
        ...(next === 'FAILED' ? { errorMsg: error?.slice(0, 500) } : {}),
      },
    });
  }

  // ─── Merchant views ────────────────────────────────────────────────────
  customerLog(businessId: string, customerId: string) {
    return this.prisma.notification.findMany({
      where: { businessId, customerId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true, event: true, channel: true, status: true, templateName: true, body: true, errorMsg: true,
        triggeredBy: true, createdAt: true, sentAt: true, deliveredAt: true, readAt: true, planId: true, scheduleId: true,
      },
    });
  }
}
