import { Injectable, Logger, NotFoundException } from '@nestjs/common';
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
}
