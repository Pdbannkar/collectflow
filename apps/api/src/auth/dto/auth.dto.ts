import { IsString, IsEnum, IsIn, IsOptional, Length, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SendOtpDto {
  @ApiProperty({ example: '9876543210' })
  @IsString()
  @Matches(/^[6-9]\d{9}$/, { message: 'Invalid Indian mobile number' })
  phone: string;

  @ApiProperty({ enum: ['login', 'register', 'verify'] })
  @IsEnum(['login', 'register', 'verify'])
  purpose: string;

  @ApiProperty({ enum: ['whatsapp', 'sms'], required: false, description: 'Empty = server default (WhatsApp first, then SMS)' })
  @IsOptional()
  @IsIn(['whatsapp', 'sms'])
  channel?: 'whatsapp' | 'sms';
}

export class VerifyOtpDto {
  @ApiProperty({ example: '9876543210' })
  @IsString()
  @Matches(/^[6-9]\d{9}$/, { message: 'Invalid Indian mobile number' })
  phone: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 6, { message: 'OTP must be exactly 6 digits' })
  otp: string;

  @ApiProperty({ enum: ['login', 'register', 'verify'] })
  @IsEnum(['login', 'register', 'verify'])
  purpose: string;
}

export class WhatsAppStartDto {
  @ApiProperty({ example: '9876543210' })
  @IsString()
  @Matches(/^[6-9]\d{9}$/, { message: 'Invalid Indian mobile number' })
  phone: string;

  @ApiProperty({ enum: ['login', 'register'] })
  @IsIn(['login', 'register'])
  purpose: 'login' | 'register';
}

export class WhatsAppCheckDto {
  @ApiProperty({ description: 'The "request" value from /auth/whatsapp/start' })
  @IsString()
  @Matches(/^[a-z0-9]{10,40}\.[a-f0-9]{64}$/, { message: 'Invalid request' })
  request: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  refreshToken: string;
}
