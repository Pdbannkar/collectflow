import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

/** Same shape as apps/web/lib/status-view.ts (StatusView). Keep the two in step. */
export type InstalmentState =
  | 'PAID' | 'SCHEDULED' | 'NOTIFIED' | 'DUE' | 'PROCESSING' | 'FAILED' | 'RETRY_SCHEDULED' | 'OVERDUE' | 'PAUSED' | 'CANCELLED';

const IST_OFFSET = 5.5 * 3600_000;
const istDate = (d: Date) => new Date(d.getTime() + IST_OFFSET).toISOString().slice(0, 10);

/** 98XXXXX233: enough for the customer to recognise, not enough to copy. */
export const maskPhone = (p: string) => (p.length >= 10 ? `${p.slice(0, 2)}${'X'.repeat(p.length - 5)}${p.slice(-3)}` : p);

@Injectable()
export class PublicStatusService {
  constructor(private prisma: PrismaService) {}

  private async link(token: string) {
    // Tokens are 22 url-safe chars; reject anything else before touching the database.
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new NotFoundException('This link is not valid');
    const link = await this.prisma.statusLink.findUnique({ where: { token } });
    if (!link || link.revokedAt) throw new NotFoundException('This link is not valid or has been replaced by a newer one');
    return link;
  }

  async view(token: string) {
    const link = await this.link(token);
    const plan = await this.prisma.paymentPlan.findUnique({
      where: { id: link.planId },
      include: {
        customer: true,
        business: true,
        schedules: { orderBy: { instalmentNo: 'asc' }, include: { paymentAttempts: { orderBy: { initiatedAt: 'asc' } } } },
        mandates: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!plan) throw new NotFoundException('This link is not valid');
    await this.prisma.statusLink.update({ where: { id: link.id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } });

    const mandate = plan.mandates[0];
    const planPaused = plan.status === 'PAUSED' || mandate?.status === 'PAUSED';
    const today = istDate(new Date());

    const instalments = plan.schedules.map((s) => {
      const amount = Number(s.amount) + Number(s.lateFee);
      const due = istDate(s.dueDate);
      let state: InstalmentState;
      if (s.status === 'PAID') state = 'PAID';
      else if (s.status === 'CANCELLED' || s.status === 'SKIPPED') state = 'CANCELLED';
      else if (s.status === 'OVERDUE') state = 'OVERDUE';
      else if (planPaused || s.status === 'PAUSED') state = 'PAUSED';
      else if (s.status === 'PROCESSING') state = 'PROCESSING';
      else if (s.status === 'RETRY_SCHEDULED') state = 'RETRY_SCHEDULED';
      else if (s.status === 'FAILED') state = 'FAILED';
      else if (due > today) state = s.status === 'NOTIFIED' ? 'NOTIFIED' : 'SCHEDULED';
      else state = 'DUE';
      return {
        no: s.instalmentNo,
        dueDate: due,
        amount,
        state,
        paidOn: s.paidAt ? istDate(s.paidAt) : null,
        method: s.paidVia === 'UPI_AUTOPAY' ? 'Autopay' : s.paidVia ? s.paidMode || 'Payment link' : null,
        failureReason: s.failureReason,
        nextRetryAt: s.nextRetryAt?.toISOString() ?? null,
        attempts: s.paymentAttempts.map((a) => ({ at: a.initiatedAt.toISOString(), ok: a.status === 'SUCCESS', reason: a.failureReason })),
      };
    });

    const sum = (f: (i: (typeof instalments)[number]) => boolean) => instalments.filter(f).reduce((t, i) => t + i.amount, 0);
    const paid = sum((i) => i.state === 'PAID');
    const paidAutopay = sum((i) => i.state === 'PAID' && i.method === 'Autopay');
    const overdue = sum((i) => i.state === 'OVERDUE');
    const paused = sum((i) => i.state === 'PAUSED');
    const scheduled = sum((i) => !['PAID', 'OVERDUE', 'PAUSED', 'CANCELLED'].includes(i.state));

    return {
      business: { name: plan.business.name, phone: plan.business.phone, verified: plan.business.status === 'APPROVED' },
      customer: { name: plan.customer.fullName, phone: maskPhone(plan.customer.phone), ref: plan.customer.referenceId },
      plan: {
        name: plan.name,
        frequency: plan.frequency,
        amount: Number(plan.instalmentAmount),
        openEnded: !plan.numberOfInstalments,
        method: plan.paymentMethod,
        status: plan.status,
        mandateStatus: mandate?.status ?? null,
        startDate: istDate(plan.startDate),
      },
      summary: {
        total: plan.numberOfInstalments ? sum((i) => i.state !== 'CANCELLED') : null, // includes late fees
        paid, paidAutopay, paidManual: paid - paidAutopay, scheduled, overdue, paused,
      },
      instalments,
      payLink: null as string | null, // filled once PayU payment links are live
      generatedAt: new Date().toISOString(),
    };
  }

  async report(token: string, dto: { reason: string; message?: string; contactPhone?: string }) {
    const link = await this.link(token);
    const open = await this.prisma.statusReport.count({ where: { statusLinkId: link.id, status: 'OPEN' } });
    if (open >= 3) return { ok: true, duplicate: true }; // stop one link flooding the admin queue
    await this.prisma.statusReport.create({
      data: { statusLinkId: link.id, businessId: link.businessId, reason: dto.reason, message: dto.message, contactPhone: dto.contactPhone },
    });
    return { ok: true };
  }
}
