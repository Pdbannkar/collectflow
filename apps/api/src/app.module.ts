import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { BusinessesModule } from './businesses/businesses.module';
import { CustomersModule } from './customers/customers.module';
import { PaymentPlansModule } from './payment-plans/payment-plans.module';
import { PaymentsModule } from './payments/payments.module';
import { MandatesModule } from './mandates/mandates.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { ReportsModule } from './reports/reports.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { AdminModule } from './admin/admin.module';
import { SupportModule } from './support/support.module';
import { PublicStatusModule } from './public-status/public-status.module';
import { BusinessPageModule } from './business-page/business-page.module';
import { PayuModule } from './payu/payu.module';
import { WorkspaceModule } from './workspace/workspace.module';
import { KycModule } from './kyc/kyc.module';
import { EnquiriesModule } from './enquiries/enquiries.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local', '.env'] }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    BusinessesModule,
    CustomersModule,
    PaymentPlansModule,
    PaymentsModule,
    MandatesModule,
    WebhooksModule,
    ReportsModule,
    NotificationsModule,
    SubscriptionsModule,
    AdminModule,
    SupportModule,
    PublicStatusModule,
    BusinessPageModule,
    PayuModule,
    WorkspaceModule,
    KycModule,
    EnquiriesModule,
  ],
  // Applies the rate limits (and the stricter @Throttle limits on OTP routes) to every request.
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
