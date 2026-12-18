import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BusinessId } from '../common/decorators/business-id.decorator';
import { WorkspaceService } from './workspace.service';

/** The business dashboard's data and actions (customers, plans, dues, collections, AutoPay). */
@ApiTags('workspace')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('workspace')
export class WorkspaceController {
  constructor(private readonly svc: WorkspaceService) {}

  @Get()
  get(@BusinessId() biz: string) {
    return this.svc.get(biz);
  }

  @Post('customers')
  addCustomer(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.addCustomer(biz, b);
  }

  @Post('plans')
  addPlan(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.addPlan(biz, b);
  }

  @Post('plans/:id/toggle')
  toggle(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.togglePlan(biz, id);
  }

  /** New (or the same pending) AutoPay approval link for the customer. */
  @Post('plans/:id/mandate')
  mandate(@BusinessId() biz: string, @Param('id') id: string, @Body() b: any) {
    return this.svc.requestMandate(biz, id, !!b?.locked);
  }

  @Delete('plans/:id/mandate')
  cancelMandate(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.cancelMandate(biz, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('dues/:id/rehit')
  rehit(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.rehit(biz, id);
  }

  @Put('dues/:id/promise')
  setPromise(@BusinessId() biz: string, @Param('id') id: string, @Body() b: any) {
    return this.svc.setPromise(biz, id, b);
  }

  @Delete('dues/:id/promise')
  clearPromise(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.clearPromise(biz, id);
  }

  @Post('dues/:id/waive')
  waive(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.waiveLateFee(biz, id);
  }

  @Post('collections')
  collect(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.collect(biz, b);
  }

  @Put('settings')
  settings(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.updateSettings(biz, b);
  }

  @Post('messages')
  message(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.logMessage(biz, b);
  }

  @Post('wallet/topup')
  topupWallet(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.topupWallet(biz, b);
  }

  @Post('credit-reports')
  requestCreditReport(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.requestCreditReport(biz, b);
  }

  @Post('credit-reports/:id/complete')
  completeCreditReport(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.completeCreditReport(biz, id);
  }

  @Post('staff')
  addStaffMember(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.addStaffMember(biz, b);
  }

  @Delete('staff/:id')
  removeStaffMember(@BusinessId() biz: string, @Param('id') id: string) {
    return this.svc.removeStaffMember(biz, id);
  }

  @Post('documents')
  uploadDocument(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.uploadDocument(biz, b);
  }

  @Post('bank-change-request')
  requestBankChange(@BusinessId() biz: string, @Body() b: any) {
    return this.svc.requestBankChange(biz, b);
  }
}
