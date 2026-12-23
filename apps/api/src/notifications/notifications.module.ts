import { Module } from '@nestjs/common';
import { NotificationsController, NotificationsHooksController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController, NotificationsHooksController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
