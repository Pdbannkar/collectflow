import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PayuService } from '../payu/payu.service';
import { KycService } from '../kyc/kyc.service';
import { addPeriodsYmd, istDate, istMidnight, Freq } from '../common/ist';

/**
 * The dashboard's data, in the same shape as apps/web/lib/engine.ts `Data`, read from and written to
 * the database for signed-in businesses. Keep the two in step.
 */
const FREQS = ['DAILY', 'WEEKLY', 'FORTNIGHTLY', 'MONTHLY', 'QUARTERLY'] as const;
// UPI AutoPay does not accept debits below this.
const MIN_AUTOPAY = 3;

// The bank's reference (UTR) for a debit, from whatever field PayU used.
function bankRef(r: unknown): string | undefined {
  const o = (r ?? {}) as Record<string, unknown>;
  for (const k of ['bank_ref_num', 'bank_ref_no', 'bankReferenceNumber', 'utr']) {
    const v = o[k];
    if (typeof v === 'string' && v.trim() && v.trim().toUpperCase() !== 'NA') return v.trim();
  }
  return undefined;
}
const MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Payment Link'] as const;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const EVENTS = ['PRE_DEBIT_NOTICE', 'PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'RETRY_SCHEDULED', 'PAYMENT_OVERDUE', 'MANDATE_ACTIVE', 'MANDATE_PAUSED', 'MANDATE_CANCELLED', 'STATUS_LINK'];

const DEFAULT_SETTINGS = {
  industry: 'EDUCATION',
  graceDays: 3,
  lateFee: { enabled: true, afterDays: 5, amount: 100 },
  reminders: true,
  receipts: true,
};

const INDUSTRY_OF: Record<string, string> = {
  SCHOOL: 'EDUCATION', TUITION: 'EDUCATION', MESS: 'MESS', RENT: 'RENT', MOBILE_SHOP: 'LENDING',
  ELECTRONICS: 'LENDING', MEMBERSHIP: 'SUBSCRIPTION', LENDING: 'LENDING', OTHER: 'SUBSCRIPTION',
};

const str = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const amountOf = (v: unknown) => {
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) throw new BadRequestException('Enter a valid amount.');
  return n;
};
const mandateStatus = (s: string) => (s === 'ACTIVE' ? 'ACTIVE' : s === 'PAUSED' ? 'PAUSED' : ['PENDING', 'AUTHORISATION_REQUESTED'].includes(s) ? 'PENDING' : 'REVOKED');

@Injectable()
export class WorkspaceService {
  constructor(private prisma: PrismaService, private notify: NotificationsService, private payu: PayuService, private kyc: KycService) {}

  private biz(businessId: string | undefined) {
    if (!businessId) throw new BadRequestException('No business selected');
    return businessId;
  }

  // ─── Read ──────────────────────────────────────────────────────────────
  async get(businessId?: string) {
    const id = this.biz(businessId);
    const business = await this.prisma.business.findUnique({ where: { id } });
    if (!business) throw new NotFoundException('Business not found');

    const [customers, plans, schedules, oneTimes, messages] = await Promise.all([
      this.prisma.customer.findMany({ where: { businessId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.paymentPlan.findMany({
        where: { businessId: id, status: { in: ['ACTIVE', 'PAUSED'] } },
        orderBy: { createdAt: 'desc' },
        include: { mandates: { orderBy: { createdAt: 'desc' }, take: 1 }, statusLinks: { where: { revokedAt: null }, orderBy: { createdAt: 'desc' }, take: 1 } },
      }),
      this.prisma.paymentSchedule.findMany({
        where: { businessId: id, plan: { status: { in: ['ACTIVE', 'PAUSED'] } } },
        orderBy: { dueDate: 'asc' },
        include: { plan: { select: { customerId: true, lateFeeAmount: true } }, paymentAttempts: { orderBy: { initiatedAt: 'asc' } }, collections: { orderBy: { recordedAt: 'asc' } } },
      }),
      this.prisma.manualCollection.findMany({ where: { businessId: id, scheduleId: null }, orderBy: { recordedAt: 'desc' } }),
      this.prisma.notification.findMany({ where: { businessId: id, provider: 'manual' }, orderBy: { createdAt: 'desc' }, take: 300 }),
    ]);

    const settings = { ...DEFAULT_SETTINGS, industry: INDUSTRY_OF[business.category] ?? 'EDUCATION', ...((business.settings as object) ?? {}) };
    return {
      settings: { ...settings, businessName: business.name, businessPhone: (settings as any).businessPhone ?? business.phone },
      customers: customers.map((c) => {
        const f = (c.customFields ?? {}) as Record<string, any>;
        return { id: c.id, name: c.fullName, phone: c.phone, refId: c.referenceId ?? undefined, email: c.email ?? undefined, pan: f.pan, panVerified: !!f.panVerified };
      }),
      plans: plans.map((p) => {
        const m = p.mandates[0];
        return {
          id: p.id,
          customerId: p.customerId,
          name: p.name,
          amount: Number(p.instalmentAmount),
          frequency: p.frequency,
          count: p.numberOfInstalments,
          startDate: istDate(p.startDate),
          notes: p.notes ?? undefined,
          noLateFee: p.lateFeeAmount != null && Number(p.lateFeeAmount) === 0 ? true : undefined,
          createdAt: p.createdAt.toISOString(),
          status: p.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
          statusToken: p.statusLinks[0]?.token,
          mandate: m && m.status !== 'CANCELLED'
            ? {
                status: mandateStatus(m.status),
                locked: m.irrevocable,
                umrn: m.providerMandateId ?? 'Waiting for approval',
                createdAt: m.createdAt.toISOString(),
                activeSince: m.activatedAt?.toISOString(),
                approvalUrl: m.authToken && mandateStatus(m.status) === 'PENDING' ? this.payu.approvalUrl(m.authToken) : undefined,
              }
            : null,
        };
      }),
      dues: schedules.map((s) => ({
        id: s.id,
        planId: s.planId,
        customerId: s.plan.customerId,
        seq: s.instalmentNo,
        dueDate: istDate(s.dueDate),
        amount: Number(s.amount),
        // Only finished debits count as attempts; one still with the bank shows as `processing`.
        attempts: s.paymentAttempts.filter((a) => a.status === 'SUCCESS' || a.status === 'FAILED').map((a) => ({
          id: a.id,
          at: (a.confirmedAt ?? a.initiatedAt).toISOString(),
          ok: a.status === 'SUCCESS',
          amount: Number(a.amount),
          reason: a.failureReason ?? undefined,
          manual: a.manual || undefined,
          ref: a.status === 'SUCCESS' ? (bankRef(a.providerResponse) ?? a.providerPaymentId ?? undefined) : undefined,
          fee: a.platformFee != null ? Number(a.platformFee) : undefined,
        })),
        collections: s.collections.map((c) => this.collectionOut(c)),
        lateFeeWaived: s.lateFeeWaived || (s.plan.lateFeeAmount != null && Number(s.plan.lateFeeAmount) === 0) || undefined,
        promise: s.promiseDate ? { date: istDate(s.promiseDate), note: s.promiseNote ?? undefined, madeOn: istDate(s.promiseMadeOn ?? s.updatedAt) } : undefined,
        processing: s.paymentAttempts.some((a) => a.status === 'PENDING' || a.status === 'INITIATED') || undefined,
        payuPreDebitAt: s.payuPreDebitAt?.toISOString(),
        nextRetryAt: s.nextRetryAt?.toISOString(),
      })),
      oneTimes: oneTimes.map((o) => ({ ...this.collectionOut(o), customerId: o.customerId })),
      messages: messages.map((n) => ({
        id: n.id, customerId: n.customerId, planId: n.planId ?? undefined, event: n.event, at: n.createdAt.toISOString(),
        via: n.templateName === 'api' ? 'WhatsApp API' : 'WhatsApp (your phone)',
      })),
      payu: { childKeySet: !!business.payuChildKey },
    };
  }

  private collectionOut(c: { id: string; amount: Prisma.Decimal; date: Date; recordedAt: Date; mode: string; ref: string | null; by: string | null; note: string | null }) {
    return {
      id: c.id, amount: Number(c.amount), date: c.date.toISOString().slice(0, 10), recordedAt: c.recordedAt.toISOString(),
      mode: c.mode, ref: c.ref ?? undefined, by: c.by ?? undefined, note: c.note ?? undefined,
    };
  }

  // ─── Customers ─────────────────────────────────────────────────────────
  async addCustomer(businessId: string | undefined, b: any) {
    const id = this.biz(businessId);
    const name = str(b?.name, 100);
    const phone = String(b?.phone ?? '').replace(/\D/g, '').slice(-10);
    if (!name || phone.length !== 10) throw new BadRequestException('Name and a 10-digit mobile number are required.');
    const pan = str(b?.pan, 10)?.toUpperCase();
    // "Verified" only with a proof from POST /kyc/pan for this PAN and this business, never on the page's word.
    const panVerified = !!pan && this.kyc.proofValid(b?.panProof, pan, id);
    try {
      const c = await this.prisma.customer.create({
        data: {
          businessId: id, fullName: name, phone, referenceId: str(b?.refId, 60), email: str(b?.email, 120),
          customFields: pan ? { pan, panVerified } : {},
        },
      });
      return { id: c.id, name: c.fullName, phone: c.phone, refId: c.referenceId ?? undefined, email: c.email ?? undefined, pan, panVerified };
    } catch (e: any) {
      if (e?.code === 'P2002') throw new BadRequestException('A customer with this mobile number already exists.');
      throw e;
    }
  }

  // ─── Plans ─────────────────────────────────────────────────────────────
  async addPlan(businessId: string | undefined, b: any) {
    const id = this.biz(businessId);
    const customer = await this.prisma.customer.findFirst({ where: { id: String(b?.customerId ?? ''), businessId: id } });
    if (!customer) throw new NotFoundException('Customer not found');
    const name = str(b?.name, 100);
    if (!name) throw new BadRequestException('Plan name is required.');
    const amount = amountOf(b?.amount);
    const frequency = FREQS.includes(b?.frequency) ? (b.frequency as Freq) : null;
    if (!frequency) throw new BadRequestException('Choose how often to collect.');
    const count = b?.count == null ? null : Math.floor(Number(b.count));
    if (count != null && (!Number.isFinite(count) || count < 1 || count > 1000)) throw new BadRequestException('Enter the number of payments (1 to 1000).');
    const start = String(b?.startDate ?? '');
    if (!YMD.test(start)) throw new BadRequestException('Enter a start date.');
    if (b?.autopay && amount < MIN_AUTOPAY) throw new BadRequestException(`UPI AutoPay needs at least ₹${MIN_AUTOPAY} per payment.`);
    const notes = str(b?.notes, 200) ?? null;
    // Check AutoPay limits before saving anything, so a refused plan isn't left half-made.
    if (b?.autopay) await this.payu.assertMandateAllowed(id, amount);

    const plan = await this.prisma.paymentPlan.create({
      data: {
        businessId: id, customerId: customer.id, name, frequency, startDate: istMidnight(start),
        endDate: count ? istMidnight(addPeriodsYmd(start, frequency, count - 1)) : null,
        numberOfInstalments: count, instalmentAmount: amount,
        totalAmount: count ? amount * count : amount, outstandingAmount: count ? amount * count : amount,
        paymentMethod: b?.autopay ? 'UPI_AUTOPAY' : 'MANUAL', requiresMandate: !!b?.autopay, status: 'ACTIVE',
        notes, lateFeeAmount: b?.lateFee === false ? 0 : null,
      },
    });
    await this.payu.buildSchedules(plan.id);
    await this.notify.ensureStatusLink(plan.id);
    let approvalUrl: string | undefined;
    if (b?.autopay) {
      approvalUrl = (await this.payu.requestMandate(plan.id, id, !!b?.locked)).url;
      await this.notify.notifyPlan('MANDATE_REQUESTED', plan.id).catch(() => undefined);
    }
    return { id: plan.id, approvalUrl };
  }

  private async plan(businessId: string | undefined, planId: string) {
    const p = await this.prisma.paymentPlan.findFirst({ where: { id: planId, businessId: this.biz(businessId) } });
    if (!p) throw new NotFoundException('Plan not found');
    return p;
  }

  async togglePlan(businessId: string | undefined, planId: string) {
    const p = await this.plan(businessId, planId);
    await this.prisma.paymentPlan.update({ where: { id: p.id }, data: { status: p.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' } });
  }

  async requestMandate(businessId: string | undefined, planId: string, locked: boolean) {
    const p = await this.plan(businessId, planId);
    return this.payu.requestMandate(p.id, p.businessId, locked);
  }

  async cancelMandate(businessId: string | undefined, planId: string) {
    const p = await this.plan(businessId, planId);
    const m = await this.prisma.mandate.findFirst({ where: { planId: p.id }, orderBy: { createdAt: 'desc' } });
    if (m?.irrevocable && m.status === 'ACTIVE') throw new BadRequestException('This is a locked (irrevocable) mandate. It cannot be cancelled.');
    await this.payu.cancelMandate(p.id, p.businessId);
  }

  // ─── Dues ──────────────────────────────────────────────────────────────
  private async due(businessId: string | undefined, dueId: string) {
    const s = await this.prisma.paymentSchedule.findFirst({ where: { id: dueId, businessId: this.biz(businessId) }, include: { plan: true } });
    if (!s) throw new NotFoundException('Payment not found');
    return s;
  }

  async rehit(businessId: string | undefined, dueId: string) {
    const s = await this.due(businessId, dueId);
    const a = await this.payu.debit(s.id, true);
    return { status: a?.status ?? 'SKIPPED', reason: a?.failureReason ?? undefined };
  }

  async setPromise(businessId: string | undefined, dueId: string, b: any) {
    const s = await this.due(businessId, dueId);
    if (!YMD.test(String(b?.date ?? ''))) throw new BadRequestException('Choose a date.');
    await this.prisma.paymentSchedule.update({
      where: { id: s.id }, data: { promiseDate: istMidnight(b.date), promiseNote: str(b?.note, 300) ?? null, promiseMadeOn: new Date() },
    });
  }

  async clearPromise(businessId: string | undefined, dueId: string) {
    const s = await this.due(businessId, dueId);
    await this.prisma.paymentSchedule.update({ where: { id: s.id }, data: { promiseDate: null, promiseNote: null, promiseMadeOn: null } });
  }

  async waiveLateFee(businessId: string | undefined, dueId: string) {
    const s = await this.due(businessId, dueId);
    await this.prisma.paymentSchedule.update({ where: { id: s.id }, data: { lateFeeWaived: true } });
  }

  /**
   * Money received by hand. With a due: pays that due, then later unpaid dues of the same plan,
   * and records anything left over as an advance. `allocations` is what the dashboard worked out
   * (it knows the late fees); every id is checked against this business.
   */
  async collect(businessId: string | undefined, b: any) {
    const id = this.biz(businessId);
    const customer = await this.prisma.customer.findFirst({ where: { id: String(b?.customerId ?? ''), businessId: id } });
    if (!customer) throw new NotFoundException('Customer not found');
    const amount = amountOf(b?.amount);
    const date = String(b?.date ?? '');
    if (!YMD.test(date)) throw new BadRequestException('Enter the date the money was received.');
    const mode = MODES.includes(b?.mode) ? b.mode : 'Cash';
    const common = { businessId: id, customerId: customer.id, date: new Date(`${date}T00:00:00Z`), mode, ref: str(b?.ref, 80), by: str(b?.by, 80), note: str(b?.note, 300) };

    const allocations: { dueId: string; amount: number }[] = Array.isArray(b?.allocations) ? b.allocations.slice(0, 200) : [];
    let left = amount;
    const writes: Prisma.PrismaPromise<unknown>[] = [];
    if (allocations.length) {
      const ids = allocations.map((a) => String(a.dueId));
      const owned = await this.prisma.paymentSchedule.findMany({ where: { id: { in: ids }, businessId: id, plan: { customerId: customer.id } }, select: { id: true } });
      const ok = new Set(owned.map((o) => o.id));
      for (const a of allocations) {
        const pay = Math.min(left, Math.round(Number(a.amount) * 100) / 100);
        if (!ok.has(String(a.dueId)) || !(pay > 0)) continue;
        left = Math.round((left - pay) * 100) / 100;
        writes.push(this.prisma.manualCollection.create({ data: { ...common, scheduleId: String(a.dueId), amount: pay } }));
      }
    }
    if (left > 0) {
      writes.push(this.prisma.manualCollection.create({ data: { ...common, amount: left, note: allocations.length ? 'Advance / extra amount' : common.note } }));
    }
    await this.prisma.$transaction(writes);
    // Mark dues that are now fully paid.
    for (const a of allocations) {
      const s = await this.prisma.paymentSchedule.findFirst({ where: { id: String(a.dueId), businessId: id }, include: { collections: true, paymentAttempts: { where: { status: 'SUCCESS' } } } });
      if (!s || s.status === 'PAID') continue;
      const paid = s.collections.reduce((x, c) => x + Number(c.amount), 0) + s.paymentAttempts.reduce((x, p) => x + Number(p.amount), 0);
      if (paid + 0.001 >= Number(s.amount) + (s.lateFeeWaived ? 0 : Number(s.lateFee))) {
        await this.prisma.paymentSchedule.update({ where: { id: s.id }, data: { status: 'PAID', paidAt: new Date(`${date}T12:00:00+05:30`), paidVia: 'MANUAL', paidMode: mode } });
      }
    }
  }

  // ─── Settings & messages ───────────────────────────────────────────────
  async updateSettings(businessId: string | undefined, b: any) {
    const id = this.biz(businessId);
    const cur = await this.prisma.business.findUnique({ where: { id }, select: { settings: true, name: true, kyc: true } });
    const next: Record<string, any> = { ...((cur?.settings as object) ?? {}) };
    if (b?.industry && ['LENDING', 'RENT', 'MESS', 'EDUCATION', 'SUBSCRIPTION'].includes(b.industry)) next.industry = b.industry;
    if (b?.graceDays != null) next.graceDays = Math.max(0, Math.min(60, Math.floor(Number(b.graceDays) || 0)));
    if (b?.lateFee) {
      next.lateFee = {
        enabled: !!b.lateFee.enabled,
        afterDays: Math.max(0, Math.min(90, Math.floor(Number(b.lateFee.afterDays) || 0))),
        amount: Math.max(0, Math.min(100000, Number(b.lateFee.amount) || 0)),
      };
    }
    for (const k of ['reminders', 'receipts'] as const) if (typeof b?.[k] === 'boolean') next[k] = b[k];
    if (b?.businessPhone !== undefined) next.businessPhone = String(b.businessPhone).replace(/\D/g, '').slice(-10) || undefined;
    if (b?.notify && typeof b.notify === 'object') {
      next.notify = Object.fromEntries(Object.entries(b.notify).filter(([, v]) => typeof v === 'boolean').slice(0, 20));
    }
    const data: Prisma.BusinessUpdateInput = { settings: next };
    if (str(b?.businessName, 120) && str(b.businessName, 120) !== cur?.name) {
      // The bank account was matched to this name, so it is locked once the account is verified.
      if ((cur?.kyc as any)?.bank?.verified) throw new BadRequestException('Your business name is locked after bank verification. Contact CollectFlow support to change it.');
      data.name = str(b.businessName, 120);
    }
    await this.prisma.business.update({ where: { id }, data });
  }

  async logMessage(businessId: string | undefined, b: any) {
    const id = this.biz(businessId);
    const customer = await this.prisma.customer.findFirst({ where: { id: String(b?.customerId ?? ''), businessId: id } });
    if (!customer) throw new NotFoundException('Customer not found');
    await this.prisma.notification.create({
      data: {
        businessId: id, customerId: customer.id, planId: str(b?.planId, 40) ?? null, event: EVENTS.includes(b?.event) ? b.event : 'STATUS_LINK', channel: 'WHATSAPP',
        recipient: customer.phone, body: '', status: 'SENT', provider: 'manual', templateName: 'phone',
        triggeredBy: 'business', sentAt: new Date(), providerMessageId: `manual_${randomBytes(8).toString('hex')}`,
      },
    });
  }
}
