import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { BusinessStatus, TicketStatus } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { AdminService } from './admin.service';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

class UpdateReportDto {
  @ApiProperty({ enum: STATUSES, required: false })
  @IsOptional()
  @IsIn(STATUSES)
  status?: TicketStatus;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  adminNote?: string;
}

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly svc: AdminService) {}

  @Get('status-reports')
  statusReports(@Query('status') status?: string) {
    return this.svc.statusReports(STATUSES.includes(status ?? '') ? (status as TicketStatus) : undefined);
  }

  @Patch('status-reports/:id')
  updateStatusReport(@Param('id') id: string, @Body() dto: UpdateReportDto) {
    return this.svc.updateStatusReport(id, dto);
  }

  @Get('businesses')
  businesses(@Query('status') status?: string) {
    return this.svc.businesses(BIZ_STATUSES.includes(status ?? '') ? (status as BusinessStatus) : undefined);
  }

  @Post('businesses/:id/approve')
  approve(@Param('id') id: string, @Body() b: any, @CurrentUser() user: any) {
    return this.svc.approveBusiness(id, user?.id, { payuChildKey: typeof b?.payuChildKey === 'string' ? b.payuChildKey.slice(0, 64) : undefined, note: typeof b?.note === 'string' ? b.note.slice(0, 500) : undefined });
  }

  @Post('businesses/:id/reject')
  reject(@Param('id') id: string, @Body() b: any, @CurrentUser() user: any) {
    return this.svc.rejectBusiness(id, user?.id, String(b?.reason ?? ''));
  }

  @Post('businesses/:id/unlock')
  unlock(@Param('id') id: string, @Body() b: any, @CurrentUser() user: any) {
    return this.svc.unlockKyc(id, user?.id, String(b?.field ?? ''));
  }
}

const BIZ_STATUSES = ['PENDING', 'DOCUMENTS_REQUIRED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED'];
