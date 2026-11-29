import { ConfigService } from '@nestjs/config';

/** JWT signing secret. In production the server refuses to start without a real one. */
export function jwtSecret(cfg: ConfigService): string {
  const secret = cfg.get<string>('JWT_SECRET');
  if (secret && secret.length >= 32) return secret;
  if (cfg.get('NODE_ENV') === 'production') {
    throw new Error('JWT_SECRET must be set (at least 32 characters) in production.');
  }
  return 'dev-secret-change-in-production-0123456789';
}
