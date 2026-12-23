import {
  Injectable, UnauthorizedException, BadRequestException, Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { OtpService } from './otp.service';
import { SendOtpDto, VerifyOtpDto } from './dto/auth.dto';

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

    // Rate limits per phone: 3 a minute, 10 an hour.
    const [lastMinute, lastHour] = await Promise.all([
      this.prisma.otpToken.count({ where: { phone, createdAt: { gte: new Date(Date.now() - 60_000) } } }),
      this.prisma.otpToken.count({ where: { phone, createdAt: { gte: new Date(Date.now() - 3_600_000) } } }),
    ]);
    if (lastMinute >= 3) throw new BadRequestException('Too many OTP requests. Please wait a minute.');
    if (lastHour >= 10) throw new BadRequestException('Too many OTP requests. Please try again in an hour.');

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
