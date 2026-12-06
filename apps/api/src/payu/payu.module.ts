import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PayuClient } from './payu.client';
import { PayuController } from './payu.controller';
import { PayuService } from './payu.service';

@Module({
  imports: [NotificationsModule],
  controllers: [PayuController],
  providers: [PayuClient, PayuService],
  exports: [PayuService],
})
export class PayuModule {}
