import { BadRequestException, Injectable, NotFoundException, ForbiddenException, ConflictException, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { KycService, cleanBusinessType } from '../kyc/kyc.service';

@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);

  constructor(private prisma: PrismaService, private kyc: KycService) {}

  async register(data: any, ownerId: string) {
    const existing = await this.prisma.business.findFirst({ where: { ownerId } });
    if (existing) throw new ConflictException('You already have a registered business.');

    const baseSlug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const slugExists = await this.prisma.business.findUnique({ where: { slug: baseSlug } });
    const slug = slugExists ? `${baseSlug}-${Date.now()}` : baseSlug;

    // Sign-up step 2 collects the PAN number (and date of birth, kept only in the browser). The PAN is
    // checked at step 4 against the name the bank returns, unless it already passed POST /kyc/pan.
    const pan = typeof data.pan === 'string' ? data.pan.trim().toUpperCase() : '';
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw new BadRequestException('Enter a valid PAN, like ABCDE1234F.');
    const proof = this.kyc.readProof(data.panProof, pan, `user:${ownerId}`);
    const businessType = cleanBusinessType(data.businessType);
    // Step 3: Udyam / GST numbers are saved as typed and checked later, only when needed.
    const udyam = typeof data.udyam === 'string' && data.udyam.trim() ? data.udyam.trim().toUpperCase().replace(/\s+/g, '') : undefined;
    if (udyam && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(udyam)) throw new BadRequestException('Enter the Udyam number like UDYAM-MH-12-1234567.');
    const gstin = typeof data.gstin === 'string' && data.gstin.trim() ? data.gstin.trim().toUpperCase() : undefined;
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) throw new BadRequestException('Enter a valid 15-character GSTIN.');
    const at = new Date().toISOString();
    const kyc = {
      pan: proof
        ? { verified: true, nameMatch: true, dobMatch: true, nameOnPan: proof.name, panLast4: pan.slice(-4), via: 'signup', at }
        : { verified: false, panLast4: pan.slice(-4) },
      ...(udyam ? { details: { udyam, at } } : {}),
    };

    const business = await this.prisma.business.create({
      data: {
        name: data.name, slug, category: data.category,
        ownerId, phone: data.phone, email: data.email,
        address: data.address, city: data.city, state: data.state,
        pinCode: data.pinCode, pan, gstin, kyc,
        businessType, website: data.website,
        description: data.description, status: 'PENDING',
      },
    });

    await this.prisma.businessMember.create({
      data: { businessId: business.id, userId: ownerId, role: 'OWNER' },
    });

    if (data.ownerName && String(data.ownerName).trim()) {
      await this.prisma.user.update({ where: { id: ownerId }, data: { name: String(data.ownerName).trim().slice(0, 100) } });
    }

    const freePlan = await this.prisma.subscriptionPlan.findFirst({ where: { tier: 'FREE_TRIAL' } });
    if (freePlan) {
      const trialEnd = new Date(Date.now() + freePlan.trialDays * 864e5);
      await this.prisma.businessSubscription.create({
        data: {
          businessId: business.id, planId: freePlan.id, status: 'TRIAL',
          billingCycle: 'MONTHLY', currentPeriodStart: new Date(),
          currentPeriodEnd: trialEnd, trialEndsAt: trialEnd,
        },
      });
    }

    this.logger.log(`Business registered: ${business.name} (${business.id})`);
    return business;
  }

  async getByOwnerId(ownerId: string) {
    return this.prisma.business.findFirst({
      where: { ownerId },
      include: { subscription: { include: { plan: true } }, members: { where: { isActive: true } } },
    });
  }

  async getById(id: string, user: any) {
    const biz = await this.prisma.business.findUnique({
      where: { id },
      include: { subscription: { include: { plan: true } } },
    });
    if (!biz) throw new NotFoundException('Business not found.');
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN' && user.businessId !== id) {
      throw new ForbiddenException('Access denied.');
    }
    return biz;
  }

  async update(id: string, data: any, user: any) {
    await this.getById(id, user);
    return this.prisma.business.update({
      where: { id },
      data: {
        name: data.name, phone: data.phone, email: data.email,
        address: data.address, city: data.city, state: data.state,
        pinCode: data.pinCode, website: data.website,
        description: data.description, gstin: data.gstin,
      },
    });
  }

  async getDashboardMetrics(businessId: string, user: any) {
    await this.getById(businessId, user);

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

    const [todayTx, monthTx, totalCustomers, activeCustomers, activePlans, pendingSchedules, failedPayments] = await Promise.all([
      this.prisma.transaction.aggregate({ where: { businessId, status: 'SUCCESS', recordedAt: { gte: today } }, _sum: { amount: true }, _count: true }),
      this.prisma.transaction.aggregate({ where: { businessId, status: 'SUCCESS', recordedAt: { gte: monthStart } }, _sum: { amount: true }, _count: true }),
      this.prisma.customer.count({ where: { businessId } }),
      this.prisma.customer.count({ where: { businessId, status: 'ACTIVE' } }),
      this.prisma.paymentPlan.count({ where: { businessId, status: 'ACTIVE' } }),
      this.prisma.paymentSchedule.count({ where: { businessId, status: { in: ['PENDING', 'DUE', 'OVERDUE'] } } }),
      this.prisma.paymentAttempt.count({ where: { businessId, status: 'FAILED', createdAt: { gte: monthStart } } }),
    ]);

    return {
      today: { collections: Number(todayTx._sum.amount || 0), count: todayTx._count },
      month: { collections: Number(monthTx._sum.amount || 0), count: monthTx._count },
      customers: { total: totalCustomers, active: activeCustomers },
      plans: { active: activePlans },
      schedules: { pending: pendingSchedules },
      payments: { failed: failedPayments },
    };
  }
}
