import { Body, Controller, ForbiddenException, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BusinessId } from '../common/decorators/business-id.decorator';
import { KycService } from './kyc.service';

/** Every check costs an APITxT credit, so all of these are rate-limited per user. */
@ApiTags('kyc')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('kyc')
export class KycController {
  constructor(private readonly kyc: KycService) {}

  /**
   * Checks a PAN (a customer's, or the owner's during sign-up). Nothing is stored; the reply carries
   * a short-lived proof the "add customer" call accepts instead of paying for a second check.
   */
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('pan')
  async pan(@Req() req: any, @Body() b: any) {
    const r = await this.kyc.checkPan(b?.pan, b?.name, b?.dob);
    const ok = r.verified && r.nameMatch && r.dobMatch;
    const scope = req.user?.businessId ?? `user:${req.user?.id ?? ''}`;
    return { ...r, ok, proof: ok ? this.kyc.panProof(r.pan, scope, r.nameOnPan) : undefined };
  }

  @Get('business')
  business(@BusinessId() biz: string) {
    return this.kyc.getBusinessKyc(this.need(biz));
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('business/pan')
  businessPan(@BusinessId() biz: string, @Body() b: any) {
    return this.kyc.verifyBusinessPan(this.need(biz), b);
  }

  /** Udyam / GST numbers and business type as typed. Saved, not checked. */
  @Post('business/details')
  businessDetails(@BusinessId() biz: string, @Body() b: any) {
    return this.kyc.saveBusinessDetails(this.need(biz), b);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('business/gst')
  businessGst(@BusinessId() biz: string, @Body() b: any) {
    return this.kyc.verifyBusinessGst(this.need(biz), b);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('business/bank')
  businessBank(@BusinessId() biz: string, @Body() b: any) {
    return this.kyc.verifyBusinessBank(this.need(biz), b);
  }

  private need(biz: string | undefined) {
    if (!biz) throw new ForbiddenException('Finish setting up your business first.');
    return biz;
  }
}
