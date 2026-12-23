import { Controller, Post, Body, Get, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { SendOtpDto, VerifyOtpDto, RefreshTokenDto, WhatsAppStartDto, WhatsAppCheckDto } from './dto/auth.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public() @Post('otp/send') @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Send OTP to mobile number' })
  sendOtp(@Body() dto: SendOtpDto) { return this.auth.sendOtp(dto); }

  @Public() @Post('otp/verify') @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Verify OTP and receive JWT tokens' })
  verifyOtp(@Body() dto: VerifyOtpDto) { return this.auth.verifyOtp(dto); }

  @Public() @Post('whatsapp/start') @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Sign in by sending us a WhatsApp message: returns the message to send' })
  startWhatsApp(@Body() dto: WhatsAppStartDto) { return this.auth.startWhatsApp(dto); }

  // Polled every few seconds. Not throttled: "request" is signed and checked before the database is touched.
  @Public() @SkipThrottle() @Post('whatsapp/check') @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Has the WhatsApp message arrived? Returns the session once' })
  checkWhatsApp(@Body() dto: WhatsAppCheckDto) { return this.auth.checkWhatsApp(dto.request); }

  @Public() @Post('refresh') @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token' })
  refresh(@Body() dto: RefreshTokenDto) { return this.auth.refreshToken(dto.refreshToken); }

  @UseGuards(JwtAuthGuard) @Post('logout') @HttpCode(HttpStatus.OK) @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout' })
  logout(@CurrentUser('id') userId: string, @Body('refreshToken') rt: string) { return this.auth.logout(userId, rt); }

  @UseGuards(JwtAuthGuard) @Get('me') @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user profile' })
  me(@CurrentUser() user: any) { return user; }
}
