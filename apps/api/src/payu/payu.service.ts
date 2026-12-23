import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { randomBytes } from 'crypto';
import type { PaymentFrequency } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PayuClient } from './payu.client';
import { PRE_APPROVAL_LIMITS } from '../kyc/kyc.service';
import {
  MAX_ATTEMPTS, addPeriodsYmd, attemptSlots, isNonPeak, istDate, istMidnight, money, platformFee, Freq,
} from '../common/ist';

const BILLING_CYCLE: Partial<Record<PaymentFrequency, { cycle: string; interval: number }>> = {
  DAILY: { cycle: 'DAILY', interval: 1 },
  WEEKLY: { cycle: 'WEEKLY', interval: 1 },
  FORTNIGHTLY: { cycle: 'WEEKLY', interval: 2 },
  MONTHLY: { cycle: 'MONTHLY', interval: 1 },
  QUARTERLY: { cycle: 'MONTHLY', interval: 3 },
};

/** PayU wants the pre-debit notice 48h before a debit, 24h for daily plans. */
const preDebitLeadMs = (f: PaymentFrequency) => (f === 'DAILY' ? 24 : 48) * 3600_000;

/** Open-ended plans (rent, gym…) get dues generated this far ahead. */
const OPEN_ENDED_DAYS_AHEAD = 35;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@Injectable()
export class PayuService {
  private readonly logger = new Logger('PayUAutoPay');
  private running = false;

  constructor(
    private prisma: PrismaService,
    private payu: PayuClient,
    private notify: NotificationsService,
    private cfg: ConfigService,
  ) {}

  get appUrl() {
    return this.notify.appUrl;
  }

  approvalUrl(token: string) {
    return `${this.appUrl}/api/payu/mandate/${token}`;
  }

  // ─── Schedules ─────────────────────────────────────────────────────────
  /** Creates missing dues: all of them for fixed plans, the next 35 days for open-ended ones. */
  async buildSchedules(planId: string, now = new Date()) {
    const plan = await this.prisma.paymentPlan.findUnique({ where: { id: planId }, include: { schedules: { select: { instalmentNo: true } } } });
    if (!plan || plan.status === 'CANCELLED' || plan.status === 'COMPLETED') return 0;
    const have = new Set(plan.schedules.map((s) => s.instalmentNo));
    const start = istDate(plan.startDate);
    const limit = istDate(new Date(now.getTime() + OPEN_ENDED_DAYS_AHEAD * 86_400_000));
    const rows = [];
    for (let seq = 1; seq <= 5000; seq++) {
      if (plan.numberOfInstalments != null && seq > plan.numberOfInstalments) break;
      const due = addPeriodsYmd(start, plan.frequency as Freq, seq - 1);
      if (plan.numberOfInstalments == null && due > limit) break;
      if (have.has(seq)) continue;
      rows.push({ businessId: plan.businessId, planId, instalmentNo: seq, dueDate: istMidnight(due), amount: plan.instalmentAmount });
    }
    if (rows.length) await this.prisma.paymentSchedule.createMany({ data: rows });
    return rows.length;
  }

  // ─── Mandate registration ──────────────────────────────────────────────
  /** Starts (or restarts) AutoPay for a plan and returns the link to send the customer. */
  /**
   * AutoPay needs a finished sign-up (bank account verified). Until an admin approves the business,
   * each mandate is capped at ₹10 and all open mandates together at ₹100.
   */
  async assertMandateAllowed(businessId: string, amount: number, planId?: string) {
    const biz = await this.prisma.business.findUnique({ where: { id: businessId }, select: { status: true, kyc: true } });
    if (!biz) throw new NotFoundException('Business not found');
    if (biz.status === 'REJECTED' || biz.status === 'SUSPENDED') throw new ForbiddenException('AutoPay is not available for this business. Please contact CollectFlow support.');
    if (biz.status === 'APPROVED') return;
    if (!(biz.kyc as any)?.bank?.verified) throw new ForbiddenException('Finish business verification (PAN and bank account) in Settings before setting up AutoPay.');
    const { perMandate, total } = PRE_APPROVAL_LIMITS;
    if (amount > perMandate) {
      throw new BadRequestException(`Until your business is approved, each AutoPay can be up to ₹${perMandate}. You can collect larger amounts after approval.`);
    }
    const open = await this.prisma.mandate.aggregate({
      where: { businessId, status: { in: ['PENDING', 'AUTHORISATION_REQUESTED', 'ACTIVE'] }, ...(planId ? { NOT: { planId } } : {}) },
      _sum: { maxAmount: true },
    });
    const used = Number(open._sum.maxAmount ?? 0);
    if (used + amount > total) {
      throw new BadRequestException(`Until your business is approved, all AutoPay mandates together can be up to ₹${total} (₹${used} already used).`);
    }
  }

  async requestMandate(planId: string, businessId: string, irrevocable = false) {
    const plan = await this.prisma.paymentPlan.findFirst({ where: { id: planId, businessId } });
    if (!plan) throw new NotFoundException('Plan not found');
    await this.assertMandateAllowed(businessId, Number(plan.instalmentAmount), planId);
    if (!BILLING_CYCLE[plan.frequency]) throw new BadRequestException('AutoPay supports daily, weekly, bi-weekly, monthly and quarterly plans.');
    const method = plan.paymentMethod === 'ENACH' ? 'ENACH' : 'UPI_AUTOPAY';
    const open = await this.prisma.mandate.findFirst({
      where: { planId, status: { in: ['PENDING', 'AUTHORISATION_REQUESTED', 'ACTIVE'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (open?.status === 'ACTIVE') throw new BadRequestException('Mandate is already active for this plan.');
    const mandate =
      open ??
      (await this.prisma.mandate.create({
        data: {
          businessId, customerId: plan.customerId, planId, method, maxAmount: plan.instalmentAmount,
          irrevocable, status: 'PENDING', authToken: randomBytes(16).toString('base64url'),
        },
      }));
    await this.prisma.paymentPlan.update({ where: { id: planId }, data: { requiresMandate: true, paymentMethod: method } });
    return { mandateId: mandate.id, url: this.approvalUrl(mandate.authToken!), created: !open };
  }

  /** The page behind the customer's approval link: posts a signed form to PayU's hosted checkout. */
  async mandatePage(token: string) {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new NotFoundException('This link is not valid');
    const m = await this.prisma.mandate.findUnique({
      where: { authToken: token },
      include: { plan: true, customer: true, business: { select: { name: true } } },
    });
    if (!m || !m.plan) throw new NotFoundException('This link is not valid');
    if (m.status === 'ACTIVE') return { done: true as const, html: this.messagePage('AutoPay is already active', 'Nothing more to do. You can close this page.') };
    if (!['PENDING', 'AUTHORISATION_REQUESTED', 'FAILED'].includes(m.status)) {
      return { done: true as const, html: this.messagePage('This link has expired', `Please ask ${m.business.name} for a new AutoPay link.`) };
    }

    if (!this.payu.configured) throw new ServiceUnavailableException('Please try again in a little while, or contact the business.');
    const plan = m.plan;
    const bc = BILLING_CYCLE[plan.frequency]!;
    const today = istDate(new Date());
    const start = istDate(plan.startDate) > today ? istDate(plan.startDate) : today;
    const end = plan.numberOfInstalments
      ? addPeriodsYmd(istDate(plan.startDate), plan.frequency as Freq, plan.numberOfInstalments)
      : addPeriodsYmd(start, 'MONTHLY', 12 * 10);
    const txnid = `MND${Date.now()}${randomBytes(2).toString('hex')}`.slice(0, 25);
    await this.prisma.mandate.update({ where: { id: m.id }, data: { status: 'AUTHORISATION_REQUESTED', registrationTxnId: txnid } });

    const returnUrl = `${this.appUrl}/api/payu/return`;
    const fields = this.payu.mandateForm({
      txnid,
      amount: this.cfg.get<string>('PAYU_MANDATE_REG_AMOUNT') || '1.00',
      productinfo: `AutoPay ${plan.name}`.slice(0, 100),
      firstname: m.customer.fullName.replace(/[^\w .-]/g, '').slice(0, 60) || 'Customer',
      email: m.customer.email || 'noreply@unicorntechlabs.online',
      phone: m.customer.phone,
      udf1: m.id,
      siDetails: {
        billingAmount: money(Number(m.maxAmount)),
        billingCurrency: 'INR',
        billingCycle: bc.cycle,
        billingInterval: bc.interval,
        paymentStartDate: start,
        paymentEndDate: end,
        remarks: `${m.business.name} ${plan.name}`.slice(0, 50),
        ...(m.irrevocable ? { revocable: false } : {}),
      },
      surl: returnUrl,
      furl: returnUrl,
    });
    const nonce = randomBytes(12).toString('base64');
    const inputs = Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(String(v))}">`).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Set up UPI AutoPay</title><style>body{font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:0 20px;text-align:center;color:#0f172a}
button{background:#4f46e5;color:#fff;border:0;border-radius:12px;padding:14px 22px;font-size:16px;font-weight:600}</style></head><body>
<h2>Set up UPI AutoPay</h2><p>${escapeHtml(m.business.name)} · ${escapeHtml(plan.name)}<br>Up to ₹${escapeHtml(Number(m.maxAmount).toLocaleString('en-IN'))} ${escapeHtml(bc.interval === 3 ? 'every 3 months' : bc.cycle.toLowerCase())}</p>
<p>You'll approve it in your UPI app. Payments are processed by PayU.</p>
<form id="f" method="post" action="${this.payu.checkoutUrl}">${inputs}<button type="submit">Continue to PayU</button></form>
<script nonce="${nonce}">document.getElementById('f').submit()</script></body></html>`;
    return { done: false as const, html, nonce, action: this.payu.checkoutUrl };
  }

  messagePage(title: string, text: string) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:0 20px;text-align:center;color:#0f172a}</style></head>
<body><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p></body></html>`;
  }

  /**
   * PayU's browser redirect (surl/furl) or server webhook for a txnid. We never trust the posted
   * status: the txnid is looked up with verify_payment and only that answer is used.
   * Returns where to send the customer's browser.
   */
  async handleCallback(body: Record<string, any>, source: 'return' | 'webhook') {
    const txnid = String(body?.txnid ?? '').slice(0, 40);
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(txnid)) throw new BadRequestException('Missing txnid');
    await this.prisma.webhookEvent
      .create({
        data: {
          provider: 'PAYU', eventType: `${source}.${String(body?.status ?? 'unknown').toLowerCase()}`.slice(0, 60),
          providerEventId: body?.mihpayid ? String(body.mihpayid) : null,
          idempotencyKey: `payu:${source}:${txnid}:${body?.status ?? ''}:${Date.now()}`,
          payload: this.safePayload(body),
        },
      })
      .catch(() => undefined);

    const mandate = await this.prisma.mandate.findUnique({ where: { registrationTxnId: txnid } });
    if (mandate) return this.settleRegistration(mandate.id, txnid);

    const attempt = await this.prisma.paymentAttempt.findUnique({ where: { idempotencyKey: txnid } });
    if (attempt) {
      await this.reconcileAttempt(attempt.id);
      return null;
    }
    this.logger.warn(`Callback for unknown txnid (${source})`);
    return null;
  }

  /** Keep the webhook log free of hashes and contact details. */
  private safePayload(body: Record<string, any>) {
    const keep = ['txnid', 'mihpayid', 'status', 'unmappedstatus', 'mode', 'amount', 'error', 'error_Message', 'field9', 'bank_ref_num', 'udf1'];
    return Object.fromEntries(keep.filter((k) => body?.[k] != null).map((k) => [k, String(body[k]).slice(0, 200)]));
  }

  private async settleRegistration(mandateId: string, txnid: string) {
    const v = await this.payu.verifyPayment(txnid);
    const m = await this.prisma.mandate.findUnique({ where: { id: mandateId }, include: { plan: { include: { statusLinks: { where: { revokedAt: null }, take: 1 } } } } });
    if (!m) return null;
    const link = m.plan?.statusLinks[0];
    const back = (ok: boolean) => (link ? `${this.appUrl}/s/${link.token}?autopay=${ok ? 'ok' : 'failed'}` : `${this.appUrl}/?autopay=${ok ? 'ok' : 'failed'}`);

    if (v.status === 'success' && v.mihpayid) {
      if (m.status !== 'ACTIVE') {
        // A successful payment is not proof of a mandate: confirm it with PayU first.
        const check = await this.payu.mandateRegistered(v.mihpayid);
        this.logger.log(`Mandate check for ${m.id}: ${check.active ? 'registered' : 'NOT registered'} (${check.summary})`);
        if (!check.active) {
          await this.prisma.mandate.update({
            where: { id: m.id },
            data: { status: 'FAILED', raw: { registration: { txnid, mihpayid: v.mihpayid, mandateCheck: check.summary } } },
          });
          return back(false);
        }
        await this.prisma.mandate.update({
          where: { id: m.id },
          data: { status: 'ACTIVE', providerMandateId: v.mihpayid, activatedAt: new Date(), raw: { registration: { txnid, mihpayid: v.mihpayid } } },
        });
        if (m.planId) await this.notify.notifyPlan('MANDATE_ACTIVE', m.planId).catch(() => undefined);
        this.logger.log(`Mandate ${m.id} active`);
      }
      return back(true);
    }
    if (v.status === 'failure' || v.status === 'failed') {
      if (m.status !== 'ACTIVE') await this.prisma.mandate.update({ where: { id: m.id }, data: { status: 'FAILED' } });
      return back(false);
    }
    return back(false); // still pending: the webhook will finish it
  }

  /** Business cancels AutoPay (not allowed for irrevocable lending mandates). */
  async cancelMandate(planId: string, businessId: string) {
    const m = await this.prisma.mandate.findFirst({ where: { planId, businessId, status: { in: ['ACTIVE', 'PAUSED', 'PENDING', 'AUTHORISATION_REQUESTED'] } }, orderBy: { createdAt: 'desc' } });
    if (!m) throw new NotFoundException('No AutoPay on this plan');
    if (m.status === 'ACTIVE' && m.providerMandateId) {
      const r = await this.payu.revokeMandate(m.providerMandateId);
      if (!r.ok) throw new BadRequestException('PayU did not cancel the mandate. Please try again.');
    }
    await this.prisma.mandate.update({ where: { id: m.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    await this.notify.notifyPlan('MANDATE_CANCELLED', planId).catch(() => undefined);
  }

  // ─── Debits ────────────────────────────────────────────────────────────
  private async outstanding(scheduleId: string) {
    const s = await this.prisma.paymentSchedule.findUnique({ where: { id: scheduleId }, include: { collections: true, paymentAttempts: { where: { status: 'SUCCESS' } } } });
    if (!s) return 0;
    const paid = s.collections.reduce((a, c) => a + Number(c.amount), 0) + s.paymentAttempts.reduce((a, p) => a + Number(p.amount), 0);
    return Math.max(0, Math.round((Number(s.amount) + (s.lateFeeWaived ? 0 : Number(s.lateFee)) - paid) * 100) / 100);
  }

  /** Sends one debit for a due. `manual` = the business pressed "Re-hit mandate". */
  async debit(scheduleId: string, manual = false) {
    const s = await this.prisma.paymentSchedule.findUnique({
      where: { id: scheduleId },
      include: { plan: { include: { customer: true, mandates: { where: { status: 'ACTIVE' }, take: 1, orderBy: { createdAt: 'desc' } } } } },
    });
    const mandate = s?.plan.mandates[0];
    if (!s || !mandate?.providerMandateId) throw new BadRequestException('AutoPay is not active for this plan.');
    if (s.plan.status !== 'ACTIVE') throw new BadRequestException('This plan is paused.');
    if (s.attemptCount >= MAX_ATTEMPTS) throw new BadRequestException('All 4 AutoPay attempts are used for this payment. Send a payment link or collect manually.');
    if (!s.payuPreDebitAt || !s.payuPreDebitAmount) throw new BadRequestException('The pre-debit notice has not gone to the bank yet.');
    if (Date.now() < s.payuPreDebitAt.getTime() + preDebitLeadMs(s.plan.frequency)) {
      throw new BadRequestException('The bank needs the pre-debit notice 48 hours before a debit. Try again later.');
    }
    const pending = await this.prisma.paymentAttempt.findFirst({ where: { scheduleId, status: { in: ['PENDING', 'INITIATED'] } } });
    if (pending) throw new BadRequestException('A debit for this payment is already with the bank.');

    // The debit must match the amount announced in the pre-debit notice.
    const left = await this.outstanding(scheduleId);
    const amount = Number(s.payuPreDebitAmount);
    if (left <= 0) {
      await this.prisma.paymentSchedule.update({ where: { id: scheduleId }, data: { status: 'PAID', paidAt: s.paidAt ?? new Date() } });
      return null;
    }
    if (left !== amount) throw new BadRequestException('Part of this payment was collected by hand, so AutoPay is skipped. Collect the rest manually.');

    const claimed = await this.prisma.paymentSchedule.updateMany({
      where: { id: scheduleId, attemptCount: s.attemptCount, status: { notIn: ['PAID', 'PROCESSING', 'CANCELLED'] } },
      data: { status: 'PROCESSING', attemptCount: { increment: 1 } },
    });
    if (!claimed.count) return null;

    const txnid = `DBT${Date.now()}${randomBytes(2).toString('hex')}`.slice(0, 25);
    const attempt = await this.prisma.paymentAttempt.create({
      data: { businessId: s.businessId, scheduleId, idempotencyKey: txnid, amount, method: 'UPI_AUTOPAY', status: 'INITIATED', manual },
    });
    try {
      const r = await this.payu.debit({ authpayuid: mandate.providerMandateId, amount: money(amount), txnid, phone: s.plan.customer.phone, email: s.plan.customer.email ?? '' });
      await this.prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { providerPaymentId: r.payuId, providerResponse: { debit: r.raw?.status ?? null } } });
      await this.applyResult(attempt.id, r.state, r.reason, r.payuId);
    } catch (e: any) {
      this.logger.error(`Debit call failed for ${scheduleId}: ${e?.message}`);
      // Leave it pending; reconcile() asks PayU with verify_payment.
      await this.prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'PENDING' } });
    }
    return this.prisma.paymentAttempt.findUnique({ where: { id: attempt.id } });
  }

  /** Asks PayU for the real result of a pending debit. */
  async reconcileAttempt(attemptId: string) {
    const a = await this.prisma.paymentAttempt.findUnique({ where: { id: attemptId } });
    if (!a || !['PENDING', 'INITIATED'].includes(a.status)) return;
    const v = await this.payu.verifyPayment(a.idempotencyKey);
    if (v.status === 'success') await this.applyResult(a.id, 'SUCCESS', undefined, v.mihpayid);
    else if (v.status === 'failure' || v.status === 'failed') await this.applyResult(a.id, 'FAILED', v.error || 'Debit declined', v.mihpayid);
    else if (Date.now() - a.initiatedAt.getTime() > 48 * 3600_000) await this.applyResult(a.id, 'FAILED', 'No answer from the bank');
  }

  private async applyResult(attemptId: string, state: 'SUCCESS' | 'FAILED' | 'PENDING', reason?: string, payuId?: string) {
    if (state === 'PENDING') {
      await this.prisma.paymentAttempt.update({ where: { id: attemptId }, data: { status: 'PENDING' } });
      return;
    }
    // Claim the transition once, so the webhook and reconcile() never both apply it.
    const claimed = await this.prisma.paymentAttempt.updateMany({
      where: { id: attemptId, status: { in: ['PENDING', 'INITIATED'] } },
      data: { status: state, confirmedAt: new Date(), failureReason: reason?.slice(0, 300), ...(payuId ? { providerPaymentId: payuId } : {}) },
    });
    if (!claimed.count) return;
    const a = await this.prisma.paymentAttempt.findUnique({ where: { id: attemptId }, include: { schedule: { include: { plan: true } } } });
    if (!a) return;
    const s = a.schedule;

    if (state === 'SUCCESS') {
      const amount = Number(a.amount);
      const fee = platformFee(amount);
      await this.prisma.$transaction([
        this.prisma.paymentSchedule.update({ where: { id: s.id }, data: { status: 'PAID', paidAt: new Date(), paidVia: 'UPI_AUTOPAY', failureReason: null, nextRetryAt: null } }),
        this.prisma.transaction.create({
          data: {
            businessId: a.businessId, attemptId: a.id, providerTxnId: payuId ?? a.providerPaymentId, amount, status: 'SUCCESS',
            method: 'UPI_AUTOPAY', platformFeeAmount: fee, netAmount: Math.round((amount - fee) * 100) / 100,
          },
        }),
        this.prisma.paymentPlan.update({
          where: { id: s.planId },
          data: { paidAmount: { increment: amount }, outstandingAmount: { decrement: amount }, instalmentsPaid: { increment: 1 } },
        }),
        this.prisma.paymentAttempt.update({ where: { id: a.id }, data: { platformFee: fee, splitStatus: 'PENDING' } }),
      ]);
      await this.splitAttempt(a.id).catch((e) => this.logger.error(`Split failed: ${e?.message}`));
      await this.notify.onDebitResult(s.id, true).catch(() => undefined);
      return;
    }

    // Failed: schedule the next NPCI slot, or give up after 4 attempts.
    const used = s.attemptCount;
    const slots = attemptSlots(istDate(s.dueDate));
    const next = used < MAX_ATTEMPTS ? slots.find((t) => t.getTime() > Date.now()) : undefined;
    await this.prisma.paymentSchedule.update({
      where: { id: s.id },
      data: next
        ? { status: 'RETRY_SCHEDULED', nextRetryAt: next, failureReason: reason?.slice(0, 300) }
        : { status: 'OVERDUE', nextRetryAt: null, failureReason: reason?.slice(0, 300) },
    });
    await this.notify.onDebitResult(s.id, false).catch(() => undefined);
  }

  /** Sends the business its share through PayU split settlement, keeping CollectFlow's fee. */
  async splitAttempt(attemptId: string) {
    const a = await this.prisma.paymentAttempt.findUnique({ where: { id: attemptId }, include: { business: { select: { payuChildKey: true, status: true } } } });
    if (!a || a.status !== 'SUCCESS' || a.splitStatus === 'DONE') return;
    // Settlement starts only once an admin has approved the business; held payouts go out on a later run.
    if (!a.business.payuChildKey || a.business.status !== 'APPROVED') {
      await this.prisma.paymentAttempt.update({ where: { id: a.id }, data: { splitStatus: 'NOT_SET' } });
      return;
    }
    if (!a.providerPaymentId) return;
    const r = await this.payu.split({
      payuId: a.providerPaymentId, childKey: a.business.payuChildKey, subTxnId: `${a.idempotencyKey}S`,
      amount: money(Number(a.amount)), fee: money(Number(a.platformFee ?? platformFee(Number(a.amount)))),
    });
    await this.prisma.paymentAttempt.update({
      where: { id: a.id },
      data: { splitStatus: r.state, providerResponse: { ...(a.providerResponse as object), split: { status: r.raw?.status ?? null, error: r.raw?.error_code ?? null } } },
    });
  }

  // ─── The AutoPay runner ────────────────────────────────────────────────
  /**
   * Every 30 minutes (and from POST /payu/cron/run for hosting that sleeps):
   * extend open-ended plans, send pre-debit notices, send debits in non-peak windows,
   * reconcile pending debits and retry pending splits. Safe to run repeatedly.
   */
  @Cron('*/30 * * * *', { timeZone: 'Asia/Kolkata' })
  async run() {
    if (!this.payu.configured || this.running) return { skipped: true };
    this.running = true;
    const out = { schedules: 0, preDebits: 0, debits: 0, reconciled: 0, splits: 0 };
    try {
      const now = new Date();
      const open = await this.prisma.paymentPlan.findMany({ where: { status: 'ACTIVE', numberOfInstalments: null }, select: { id: true }, take: 2000 });
      for (const p of open) out.schedules += await this.buildSchedules(p.id, now);

      // Pre-debit notices for dues in the next 3 days.
      const soon = await this.prisma.paymentSchedule.findMany({
        where: {
          payuPreDebitAt: null,
          status: { in: ['PENDING', 'NOTIFIED', 'DUE'] },
          dueDate: { gte: new Date(now.getTime() - 86_400_000), lte: new Date(now.getTime() + 3 * 86_400_000) },
          plan: { status: 'ACTIVE', mandates: { some: { status: 'ACTIVE' } } },
        },
        include: { plan: { include: { mandates: { where: { status: 'ACTIVE' }, take: 1, orderBy: { createdAt: 'desc' } } } } },
        take: 500,
      });
      for (const s of soon) {
        const m = s.plan.mandates[0];
        if (!m?.providerMandateId) continue;
        const amount = Math.min(await this.outstanding(s.id), Number(m.maxAmount));
        if (amount <= 0) continue;
        const debitDate = istDate(new Date(Math.max(s.dueDate.getTime(), now.getTime() + preDebitLeadMs(s.plan.frequency))));
        try {
          const r = await this.payu.preDebit({ authpayuid: m.providerMandateId, requestId: `PD${s.id}`.slice(0, 40), debitDate, amount: money(amount) });
          if (r.ok) {
            await this.prisma.paymentSchedule.update({ where: { id: s.id }, data: { payuPreDebitAt: now, payuPreDebitAmount: amount } });
            out.preDebits++;
          } else this.logger.warn(`Pre-debit refused for ${s.id}: ${r.message}`);
        } catch (e: any) {
          this.logger.error(`Pre-debit failed for ${s.id}: ${e?.message}`);
        }
      }

      // Debits, only in NPCI non-peak hours.
      if (isNonPeak(now)) {
        const ready = await this.prisma.paymentSchedule.findMany({
          where: {
            payuPreDebitAt: { not: null },
            attemptCount: { lt: MAX_ATTEMPTS },
            status: { in: ['PENDING', 'NOTIFIED', 'DUE', 'RETRY_SCHEDULED', 'FAILED'] },
            dueDate: { lte: now },
            plan: { status: 'ACTIVE', mandates: { some: { status: 'ACTIVE' } } },
          },
          include: { plan: { select: { frequency: true } } },
          take: 300,
        });
        for (const s of ready) {
          const slot = attemptSlots(istDate(s.dueDate))[s.attemptCount];
          if (!slot || slot > now) continue;
          if (now.getTime() < s.payuPreDebitAt!.getTime() + preDebitLeadMs(s.plan.frequency)) continue;
          try {
            if (await this.debit(s.id)) out.debits++;
          } catch (e: any) {
            this.logger.warn(`Debit skipped for ${s.id}: ${e?.message}`);
          }
        }
      }

      const pending = await this.prisma.paymentAttempt.findMany({
        where: { status: { in: ['PENDING', 'INITIATED'] }, initiatedAt: { lte: new Date(now.getTime() - 10 * 60_000) } },
        select: { id: true },
        take: 200,
      });
      for (const p of pending) {
        await this.reconcileAttempt(p.id).catch((e) => this.logger.error(`Reconcile failed: ${e?.message}`));
        out.reconciled++;
      }

      const splits = await this.prisma.paymentAttempt.findMany({ where: { status: 'SUCCESS', splitStatus: { in: ['PENDING', 'FAILED', 'NOT_SET'] } }, select: { id: true }, take: 200 });
      for (const sp of splits) {
        await this.splitAttempt(sp.id).catch(() => undefined);
        out.splits++;
      }
      this.logger.log(`AutoPay run: ${JSON.stringify(out)}`);
      return out;
    } finally {
      this.running = false;
    }
  }
}
