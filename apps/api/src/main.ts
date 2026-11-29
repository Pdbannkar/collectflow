import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const cfg = app.get(ConfigService);

  app.use(helmet());
  app.use(compression());
  // The web app reaches the API through its own /api rewrite (server to server), so browsers
  // only need CORS for origins listed in CORS_ORIGINS (comma separated).
  const allowed = (cfg.get<string>('CORS_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (cfg.get('NODE_ENV') !== 'production') allowed.push('http://localhost:3000', 'http://localhost:3010');
  app.enableCors({ origin: allowed, credentials: false });
  // Render sits behind a proxy (and Vercel's /api rewrite adds another hop). Set
  // TRUST_PROXY_HOPS so rate limits see the real client IP instead of the proxy's.
  app.getHttpAdapter().getInstance().set('trust proxy', Number(cfg.get('TRUST_PROXY_HOPS', 1)));
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  if (cfg.get('NODE_ENV') !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('CollectFlow API').setDescription('Multi-Business Payment Collection Platform').setVersion('1.0')
      .addBearerAuth()
      .addTag('auth').addTag('businesses').addTag('customers')
      .addTag('payment-plans').addTag('payments').addTag('mandates')
      .addTag('webhooks').addTag('reports').addTag('admin')
      .addTag('subscriptions').addTag('support')
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
    console.log(`📖 Swagger: http://localhost:${cfg.get('PORT', 3001)}/api/docs`);
  }

  const port = cfg.get<number>('PORT', 3001);
  await app.listen(port);
  console.log(`🚀 CollectFlow API → http://localhost:${port}/api/v1`);
}

bootstrap();
