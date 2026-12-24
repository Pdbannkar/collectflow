import {
  Body, Controller, ForbiddenException, Get, Headers, HttpCode, Logger, OnApplicationBootstrap, Param, Post, Query, RawBodyRequest, Req, Res,
  ServiceUnavailableException, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import { EnquiriesService } from '../enquiries/enquiries.service';
import { linkWhatsAppAccount } from './whatsapp/whatsapp.provider';

const isAdmin = (u: any) => u?.role === 'SUPER_ADMIN' || u?.role === 'ADMIN';

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Merchant actions: status links, "Resend on WhatsApp", message log. */
@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Post('plans/:planId/status-link')
  async statusLink(@Param('planId') planId: string, @CurrentUser() user: any) {
    await this.svc.assertPlanOwned(planId, user.businessId, isAdmin(user));
    const link = await this.svc.ensureStatusLink(planId);
    return { token: link.token, url: this.svc.linkUrl(link.token), createdAt: link.createdAt, viewCount: link.viewCount };
  }

  @Post('plans/:planId/status-link/rotate')
  async rotate(@Param('planId') planId: string, @CurrentUser() user: any) {
    await this.svc.assertPlanOwned(planId, user.businessId, isAdmin(user));
    const link = await this.svc.rotateStatusLink(planId);
    return { token: link.token, url: this.svc.linkUrl(link.token) };
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('plans/:planId/send-status')
  async sendStatus(@Param('planId') planId: string, @CurrentUser() user: any) {
    await this.svc.assertPlanOwned(planId, user.businessId, isAdmin(user));
    return this.svc.notifyPlan('STATUS_LINK', planId, user.id);
  }

  @Get('customers/:customerId')
  log(@Param('customerId') customerId: string, @CurrentUser() user: any) {
    if (!user.businessId) throw new ForbiddenException('No business selected');
    return this.svc.customerLog(user.businessId, customerId);
  }
}

/** WhatsApp Cloud API webhook (delivery and read receipts, incoming enquiries) and the daily-notice trigger. No user login. */
@ApiTags('notifications')
@SkipThrottle()
@Controller('notifications')
export class NotificationsHooksController implements OnApplicationBootstrap {
  private readonly logger = new Logger('WhatsAppWebhook');
  constructor(private readonly svc: NotificationsService, private cfg: ConfigService, private enquiries: EnquiriesService) {}

  onApplicationBootstrap() {
    void linkWhatsAppAccount(this.cfg); // in the background: never delays or stops the server
  }

  /**
   * Meta calls this once when you save the webhook URL in the app dashboard.
   * Meta wants the challenge echoed back as the whole plain-text body, so this writes the
   * response itself: going through the global TransformInterceptor would wrap it in JSON.
   */
  @Get('whatsapp/webhook')
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ) {
    const expected = this.cfg.get<string>('WHATSAPP_VERIFY_TOKEN');
    if (mode === 'subscribe' && expected && token && safeEqual(token, expected) && /^[\w-]{1,200}$/.test(challenge ?? '')) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    throw new UnauthorizedException('Verification failed');
  }

  @Post('whatsapp/webhook')
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string, @Body() body: any) {
    const secret = this.cfg.get<string>('WHATSAPP_APP_SECRET');
    if (!secret) throw new ServiceUnavailableException('Webhook not configured');
    const expected = 'sha256=' + createHmac('sha256', secret).update(req.rawBody ?? Buffer.alloc(0)).digest('hex');
    if (!signature || !safeEqual(signature, expected)) {
      if (signature) this.logger.warn('Delivery report refused: signature does not match. Check WHATSAPP_APP_SECRET.');
      throw new UnauthorizedException('Bad signature');
    }

    for (const entry of body?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        // Saved before we answer Meta (so a failure is retried); the reply itself is written in the background.
        if (change?.field === 'messages') await this.enquiries.receive(change.value);
        for (const st of change?.value?.statuses ?? []) {
          const at = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date();
          const err = st.errors?.[0] ? `${st.errors[0].code} ${st.errors[0].title ?? ''} ${st.errors[0].error_data?.details ?? ''}` : undefined;
          await this.svc.applyDeliveryStatus(String(st.id), String(st.status), at, err).catch((e) => this.logger.error(e?.message));
        }
      }
    }
    return { received: true };
  }

  /**
   * For an outside scheduler (cron-job.org, GitHub Actions) on free hosting that sleeps.
   * Send header x-cron-secret: <CRON_SECRET>.
   */
  @Post('cron/daily')
  @HttpCode(200)
  daily(@Headers('x-cron-secret') given: string) {
    const secret = this.cfg.get<string>('CRON_SECRET');
    if (!secret || secret.length < 24) throw new ServiceUnavailableException('CRON_SECRET is not set');
    if (!given || !safeEqual(given, secret)) throw new UnauthorizedException();
    return this.svc.dailyNotices();
  }
}
