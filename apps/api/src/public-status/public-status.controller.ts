import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PublicStatusService } from './public-status.service';

export const REPORT_REASONS = [
  'Wrong amount debited',
  'Debited but shown unpaid',
  'I did not approve this AutoPay',
  'Cannot reach the business',
  'Want to cancel AutoPay',
  'Other',
] as const;

export class ReportDto {
  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS as unknown as string[])
  reason: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;

  @ApiProperty({ required: false, example: '9876543210' })
  @IsOptional()
  @Matches(/^[6-9]\d{9}$/, { message: 'Invalid Indian mobile number' })
  contactPhone?: string;
}

/** Public "Track your autopay" page data. No login: the unguessable token is the key. */
@ApiTags('public')
@Controller('public/status')
export class PublicStatusController {
  constructor(private readonly svc: PublicStatusService) {}

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Get(':token')
  view(@Param('token') token: string) {
    return this.svc.view(token);
  }

  @Throttle({ default: { limit: 3, ttl: 3600000 } })
  @Post(':token/report')
  report(@Param('token') token: string, @Body() dto: ReportDto) {
    return this.svc.report(token, dto);
  }
}
