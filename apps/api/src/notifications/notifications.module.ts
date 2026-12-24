import { Module } from '@nestjs/common';
import { NotificationsController, NotificationsHooksController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { EnquiriesModule } from '../enquiries/enquiries.module';

@Module({
  imports: [EnquiriesModule],
  controllers: [NotificationsController, NotificationsHooksController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
