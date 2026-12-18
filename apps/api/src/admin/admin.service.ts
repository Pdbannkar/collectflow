import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { BusinessStatus, Prisma } from '@prisma/client';
import { LOCK_FIELDS } from '../kyc/kyc.service';
import type { TicketStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  constructor(private prisma: PrismaService) {}

  /** Complaints customers raised with "Report" on the public status page. */
  statusReports(status?: TicketStatus) {
    return this.prisma.statusReport.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        business: { select: { id: true, name: true, phone: true } },
        statusLink: { select: { planId: true, customer: { select: { id: true, fullName: true, phone: true } }, plan: { select: { name: true } } } },
      },
    });
  }

  async updateStatusReport(id: string, data: { status?: TicketStatus; adminNote?: string }) {
    const found = await this.prisma.statusReport.findUnique({ where: { id } });
    if (!found) throw new NotFoundException('Report not found');
    const closing = data.status === 'RESOLVED' || data.status === 'CLOSED';
    return this.prisma.statusReport.update({
      where: { id },
      data: { ...data, resolvedAt: closing ? new Date() : data.status ? null : undefined },
    });
  }

  // ─── Business approvals ────────────────────────────────────────────────
  /** Businesses with their sign-up checks, newest first; UNDER_REVIEW ones are the queue. */
  async businesses(status?: BusinessStatus) {
    const rows = await this.prisma.business.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: {
        id: true, name: true, category: true, businessType: true, city: true, state: true, phone: true, email: true,
        pan: true, gstin: true, status: true, gatewayStatus: true, rejectionReason: true, payuChildKey: true, kyc: true, createdAt: true,
        owner: { select: { name: true, phone: true } },
        _count: { select: { mandates: true } },
      },
    });
    return rows.map(({ payuChildKey, pan, ...b }) => ({
      ...b,
      panLast4: pan ? pan.slice(-4) : undefined,
      payuChildKeySet: !!payuChildKey,
    }));
  }

  private async setStatus(id: string, to: BusinessStatus, note: string, reviewedBy: string | undefined, extra: Prisma.BusinessUpdateInput = {}) {
    const b = await this.prisma.business.findUnique({ where: { id }, select: { status: true } });
    if (!b) throw new NotFoundException('Business not found');
    await this.prisma.$transaction([
      this.prisma.business.update({ where: { id }, data: { status: to, ...extra } }),
      this.prisma.businessVerification.create({ data: { businessId: id, fromStatus: b.status, toStatus: to, note, reviewedBy } }),
    ]);
    return { id, status: to };
  }

  /** Approve after PayU has verified the business: lifts the ₹10/₹100 AutoPay caps and starts settlement. */
  async approveBusiness(id: string, adminId: string | undefined, data: { payuChildKey?: string; note?: string }) {
    const b = await this.prisma.business.findUnique({ where: { id }, select: { kyc: true, payuChildKey: true } });
    if (!b) throw new NotFoundException('Business not found');
    const k = (b.kyc as any) ?? {};
    if (!k.pan?.verified || !k.bank?.verified) throw new BadRequestException('PAN and bank account must be verified before approval.');
    const childKey = data.payuChildKey?.trim() || b.payuChildKey || undefined;
    const kyc = { ...k, review: k.review ? { ...k.review, needed: false, resolvedAt: new Date().toISOString() } : undefined };
    return this.setStatus(id, 'APPROVED', data.note?.trim() || 'Approved', adminId, {
      gatewayStatus: 'APPROVED', rejectionReason: null, kyc, ...(childKey ? { payuChildKey: childKey } : {}),
    });
  }

  async rejectBusiness(id: string, adminId: string | undefined, reason: string) {
    if (!reason?.trim()) throw new BadRequestException('Give a reason for the rejection.');
    return this.setStatus(id, 'REJECTED', reason.trim(), adminId, { rejectionReason: reason.trim().slice(0, 500) });
  }

  /**
   * Lets the owner change one verified check once (after they asked support). Unlocking the bank
   * account pauses approval: it must be verified again before settlements resume.
   */
  async unlockKyc(id: string, adminId: string | undefined, field: string) {
    if (!(LOCK_FIELDS as string[]).includes(field)) throw new BadRequestException('Choose what to unlock.');
    const b = await this.prisma.business.findUnique({ where: { id }, select: { kyc: true, status: true } });
    if (!b) throw new NotFoundException('Business not found');
    const k = (b.kyc as any) ?? {};
    const kyc = { ...k, unlocked: Array.from(new Set([...(k.unlocked ?? []), field])) };
    if (field === 'bank' || field === 'pan') {
      return this.setStatus(id, 'DOCUMENTS_REQUIRED', `Unlocked ${field} for the owner to change`, adminId, { kyc });
    }
    await this.prisma.business.update({ where: { id }, data: { kyc } });
    return { id, status: b.status };
  }
}
