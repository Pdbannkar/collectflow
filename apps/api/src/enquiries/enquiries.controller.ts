import { BadRequestException, Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { ENQUIRY_STATUSES, EnquiriesService } from './enquiries.service';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('admin/enquiries')
export class EnquiriesController {
  constructor(private readonly svc: EnquiriesService) {}

  @Get()
  list(@Query('status') status?: string) {
    return this.svc.list(ENQUIRY_STATUSES.includes(status ?? '') ? status : undefined);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() b: any) {
    if (!ENQUIRY_STATUSES.includes(b?.status)) throw new BadRequestException('Unknown status');
    return this.svc.setStatus(id, b.status);
  }
}
