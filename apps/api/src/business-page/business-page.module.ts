import { Module } from '@nestjs/common';
import { BusinessPageController, PublicBusinessPageController } from './business-page.controller';
import { BusinessPageService } from './business-page.service';

@Module({ controllers: [BusinessPageController, PublicBusinessPageController], providers: [BusinessPageService] })
export class BusinessPageModule {}
