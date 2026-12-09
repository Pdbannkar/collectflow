import {
  Body, Controller, Get, Headers, HttpCode, Param, Post, Res, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import type { Response } from 'express';
import { PayuService } from './payu.service';

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Public PayU endpoints: the customer's approval link, PayU's redirect and webhook, and the runner trigger. */
@ApiTags('payu')
@Controller('payu')
export class PayuController {
  constructor(private readonly svc: PayuService, private cfg: ConfigService) {}

  /** Customer opens this from WhatsApp; it forwards them to PayU to approve UPI AutoPay. */
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get('mandate/:token')
  async mandate(@Param('token') token: string, @Res() res: Response) {
    try {
      const page = await this.svc.mandatePage(token);
      // form-action also covers redirects: live checkout (secure.payu.in) moves on to api.payu.in.
      const csp = page.done
        ? "default-src 'none'; style-src 'unsafe-inline'"
        : `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${page.nonce}'; form-action ${new URL(page.action).origin} https://*.payu.in`;
      res.status(200).setHeader('Content-Security-Policy', csp).setHeader('Cache-Control', 'no-store').type('html').send(page.html);
    } catch (e: any) {
      const status = e?.getStatus?.() ?? 500;
      res.status(status).setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'").type('html')
        .send(this.svc.messagePage(status === 503 ? 'AutoPay is not available yet' : 'This link is not valid', e?.message ?? 'Please ask the business for a new link.'));
    }
  }

  /** PayU's surl / furl: the customer's browser comes back here after approving (or not). */
  @SkipThrottle()
  @Post('return')
  async return(@Body() body: any, @Res() res: Response) {
    let to: string | null = null;
    try {
      to = await this.svc.handleCallback(body ?? {}, 'return');
    } catch {}
    res.redirect(303, to ?? `${this.svc.appUrl}/?autopay=pending`);
  }

  /** PayU server-to-server webhook (set this URL in the PayU dashboard). */
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  async webhook(@Body() body: any) {
    await this.svc.handleCallback(body ?? {}, 'webhook');
    return { received: true };
  }

  /** For an outside scheduler when free hosting sleeps. Header x-cron-secret: <CRON_SECRET>. */
  @SkipThrottle()
  @Post('cron/run')
  @HttpCode(200)
  run(@Headers('x-cron-secret') given: string) {
    const secret = this.cfg.get<string>('CRON_SECRET');
    if (!secret || secret.length < 24) throw new ServiceUnavailableException('CRON_SECRET is not set');
    if (!given || !safeEqual(given, secret)) throw new UnauthorizedException();
    return this.svc.run();
  }
}
