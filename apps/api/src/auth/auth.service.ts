import {
  Injectable, UnauthorizedException, BadRequestException, Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { OtpService } from './otp.service';
import { SendOtpDto, VerifyOtpDto, WhatsAppStartDto } from './dto/auth.dto';

const WA_MINUTES = 5;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private cfg: ConfigService,
    private otpSvc: OtpService,
  ) {}

  async sendOtp(dto: SendOtpDto) {
    const { phone, purpose, channel: requested } = dto;

    // Fail early (and without storing anything) if the code can't be delivered.
    this.otpSvc.assertCanSend(requested);

    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (purpose === 'login' && (!user || !user.isActive)) {
      throw new BadRequestException('No account found for this number. Please register first.');
    }

    await this.assertNotTooMany(phone);

    // Invalidate earlier unused OTPs
    await this.prisma.otpToken.updateMany({
      where: { phone, purpose, verified: false },
      data: { expiresAt: new Date() },
    });

    const otp = this.otpSvc.generateOtp();
    const minutes = Number(this.cfg.get('OTP_EXPIRES_MINUTES', 10));
    const expiresAt = new Date(Date.now() + minutes * 60_000);

    await this.prisma.otpToken.create({
      data: { phone, otp: this.otpSvc.hash(phone, otp), purpose, expiresAt, userId: user?.id },
    });
    const channel = await this.otpSvc.sendOtp(phone, otp, requested);

    this.logger.log(`OTP sent [${purpose}] by ${channel} to ${phone.slice(0, 4)}XXXXXX`);
    return {
      message: channel === 'whatsapp' ? 'Code sent on WhatsApp' : 'Code sent by SMS',
      channel,
      /** Channels the page may offer for "get the code another way" */
      channels: this.otpSvc.available,
      expiresIn: minutes * 60,
      ...(this.otpSvc.exposeInResponse(channel) ? { otp } : {}),
    };
  }

  /** Rate limits per phone: 3 a minute, 10 an hour, for codes and WhatsApp sign-ins together. */
  private async assertNotTooMany(phone: string) {
    const [lastMinute, lastHour] = await Promise.all([
      this.prisma.otpToken.count({ where: { phone, createdAt: { gte: new Date(Date.now() - 60_000) } } }),
      this.prisma.otpToken.count({ where: { phone, createdAt: { gte: new Date(Date.now() - 3_600_000) } } }),
    ]);
    if (lastMinute >= 3) throw new BadRequestException('Too many OTP requests. Please wait a minute.');
    if (lastHour >= 10) throw new BadRequestException('Too many OTP requests. Please try again in an hour.');
  }

  // ─── Sign in by sending us a WhatsApp message ──────────────────────────
  // The page shows a ready-typed message with a one-time code. The person sends it from their own WhatsApp to our
  // number; Meta tells us the sender's number, which proves it is theirs. We send nothing (Meta allows login codes
  // only in an approved Authentication template), and only the page that started it can collect the session.

  /** Signs an otp_tokens id, so a request can't be guessed or made up. */
  private waRequest(id: string) {
    return `${id}.${this.otpSvc.hash('wa-request', id)}`;
  }

  async startWhatsApp({ phone, purpose }: WhatsAppStartDto) {
    const number = this.otpSvc.waLoginNumber;
    if (!number) return { enabled: false as const };
    if (number.endsWith(phone)) throw new BadRequestException('This is our own WhatsApp number. Please get the code by SMS.');

    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (purpose === 'login' && (!user || !user.isActive)) {
      throw new BadRequestException('No account found for this number. Please register first.');
    }
    await this.assertNotTooMany(phone);
    const waPurpose = `wa:${purpose}`;
    await this.prisma.otpToken.updateMany({ where: { phone, purpose: waPurpose, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });

    const code = this.otpSvc.generateOtp();
    const rec = await this.prisma.otpToken.create({
      data: { phone, otp: this.otpSvc.hash(phone, code), purpose: waPurpose, expiresAt: new Date(Date.now() + WA_MINUTES * 60_000), userId: user?.id },
    });
    const text =
      `${purpose === 'register' ? 'Register my number on' : 'Sign me in to'} CollectFlow. Code: ${code}\n\n` +
      'Send this only if you opened CollectFlow yourself. If someone asked you to send it, do not.';
    return { enabled: true as const, request: this.waRequest(rec.id), number, text, expiresIn: WA_MINUTES * 60 };
  }

  /** A text message reached our WhatsApp number. `from` is the sender, as confirmed by Meta. */
  async whatsAppMessage(from: string, text: string) {
    if (!this.otpSvc.waLoginNumber) return;
    const phone = /^91([6-9]\d{9})$/.exec(from)?.[1];
    const code = /\bcode:?\s*(\d{6})\b/i.exec(text)?.[1];
    if (!phone || !code) return;
    const open = await this.prisma.otpToken.findMany({
      where: { phone, purpose: { startsWith: 'wa:' }, verified: false, expiresAt: { gt: new Date() }, attempts: { lt: 5 } },
    });
    const rec = open.find((r) => this.otpSvc.matches(phone, code, r.otp));
    if (rec) await this.prisma.otpToken.update({ where: { id: rec.id }, data: { verified: true } });
    else if (open.length) await this.prisma.otpToken.updateMany({ where: { id: { in: open.map((r) => r.id) } }, data: { attempts: { increment: 1 } } });
    this.logger.log(`WhatsApp sign-in message from ${phone.slice(0, 4)}XXXXXX: ${rec ? 'accepted' : 'no matching request'}`);
  }

  async checkWhatsApp(request: string) {
    const id = request.split('.')[0];
    const a = Buffer.from(request);
    const b = Buffer.from(this.waRequest(id));
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new BadRequestException('Invalid request');

    const rec = await this.prisma.otpToken.findUnique({ where: { id } });
    if (!rec || !rec.purpose.startsWith('wa:') || rec.expiresAt <= new Date()) return { status: 'expired' as const };
    if (!rec.verified) return { status: 'waiting' as const };
    // Single use, even if two checks arrive together.
    const used = await this.prisma.otpToken.updateMany({ where: { id, verified: true, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });
    if (used.count !== 1) return { status: 'expired' as const };
    return { status: 'ok' as const, ...(await this.signIn(rec.phone, rec.purpose.slice(3))) };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const { phone, otp, purpose } = dto;

    const record = await this.prisma.otpToken.findFirst({
      where: { phone, purpose, verified: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) throw new UnauthorizedException('OTP expired or not found. Request a new one.');

    const maxAttempts = Number(this.cfg.get('OTP_MAX_ATTEMPTS', 5));
    if (record.attempts >= maxAttempts) {
      await this.prisma.otpToken.update({ where: { id: record.id }, data: { expiresAt: new Date() } });
      throw new UnauthorizedException('Too many wrong attempts. Request a new OTP.');
    }

    await this.prisma.otpToken.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    if (!this.otpSvc.matches(phone, otp, record.otp)) throw new UnauthorizedException('Wrong OTP. Please check and try again.');

    await this.prisma.otpToken.update({ where: { id: record.id }, data: { verified: true, expiresAt: new Date() } });
    return this.signIn(phone, purpose);
  }

  /** The number is confirmed: find the account (or create it when registering) and open a session. */
  private async signIn(phone: string, purpose: string) {
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user && purpose === 'register') {
      user = await this.prisma.user.create({ data: { phone, role: 'BUSINESS_OWNER' } });
    } else if (!user) {
      throw new UnauthorizedException('No account found for this number. Please register first.');
    }
    if (!user.isActive) throw new UnauthorizedException('This account is disabled. Contact support.');

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.session(user.id);
  }

  /** User profile + fresh token pair. Used after OTP login and after registering a business. */
  async session(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const membership = await this.prisma.businessMember.findFirst({
      where: { userId: user.id, isActive: true },
      include: { business: { select: { id: true, name: true, status: true, category: true } } },
    });
    const tokens = await this.generateTokens(user, membership?.businessId);
    return {
      user: {
        id: user.id, phone: user.phone, email: user.email,
        name: user.name, role: user.role,
        businessId: membership?.businessId || null,
        business: membership?.business || null,
      },
      ...tokens,
    };
  }

  private async generateTokens(user: { id: string; phone: string; role: string }, businessId?: string | null) {
    const payload = { sub: user.id, phone: user.phone, role: user.role, businessId: businessId || null };
    const accessToken = this.jwt.sign(payload);
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: { userId: user.id, token: refreshToken, expiresAt: new Date(Date.now() + 30 * 864e5) },
    });
    return { accessToken, refreshToken };
  }

  /** Refresh tokens are single use: the old one is deleted when a new pair is issued. */
  async refreshToken(token: string) {
    const rec = await this.prisma.refreshToken.findUnique({ where: { token }, include: { user: true } });
    if (!rec || rec.expiresAt < new Date() || !rec.user.isActive) {
      if (rec) await this.prisma.refreshToken.delete({ where: { id: rec.id } }).catch(() => undefined);
      throw new UnauthorizedException('Session expired. Please log in again.');
    }
    const deleted = await this.prisma.refreshToken.deleteMany({ where: { id: rec.id } });
    if (deleted.count === 0) throw new UnauthorizedException('Session expired. Please log in again.');
    const membership = await this.prisma.businessMember.findFirst({ where: { userId: rec.user.id, isActive: true } });
    return this.generateTokens(rec.user, membership?.businessId);
  }

  async logout(userId: string, refreshToken: string) {
    if (refreshToken) await this.prisma.refreshToken.deleteMany({ where: { userId, token: refreshToken } });
    return { message: 'Logged out successfully' };
  }

  async validateUser(payload: any) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) return null;
    return { id: user.id, phone: user.phone, email: user.email, name: user.name, role: user.role, businessId: payload.businessId };
  }
}
