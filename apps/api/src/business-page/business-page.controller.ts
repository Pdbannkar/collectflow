import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { BusinessId } from '../common/decorators/business-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BusinessPageService } from './business-page.service';

/** The owner's side: read, edit and publish the page. */
@ApiTags('business-page')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('business-page')
export class BusinessPageController {
  constructor(private readonly svc: BusinessPageService) {}

  @Get()
  get(@BusinessId() biz: string, @CurrentUser() user: any) {
    return this.svc.get(biz, user.id);
  }

  @Put()
  save(@BusinessId() biz: string, @CurrentUser() user: any, @Body() body: any) {
    return this.svc.save(biz, user.id, body);
  }
}

/** The public side, read by the website's own server, so the limit covers all visitors together. */
@ApiTags('public')
@Controller('public/business')
export class PublicBusinessPageController {
  constructor(private readonly svc: BusinessPageService) {}

  @Throttle({ default: { limit: 300, ttl: 60000 } })
  @Get(':slug')
  view(@Param('slug') slug: string) {
    return this.svc.view(slug);
  }
}
