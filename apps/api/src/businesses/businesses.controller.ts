import { Controller, Get, Post, Put, Body, Param, UseGuards, ForbiddenException, BadRequestException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { BusinessesService } from './businesses.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('businesses')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('businesses')
export class BusinessesController {
  constructor(private svc: BusinessesService, private auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Register a new business (after OTP sign-up). Returns new tokens that include the business.' })
  async register(@Body() body: any, @CurrentUser() user: any) {
    if (user.role !== 'BUSINESS_OWNER') throw new ForbiddenException('Only business owner accounts can register a business.');
    if (!body?.name || String(body.name).trim().length < 2) throw new BadRequestException('Business name is required.');
    const business = await this.svc.register(body, user.id);
    return { business, ...(await this.auth.session(user.id)) };
  }

  @Get('my')
  @ApiOperation({ summary: 'Get authenticated user business' })
  getMy(@CurrentUser() user: any) {
    return this.svc.getByOwnerId(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get business by ID' })
  getById(@Param('id') id: string, @CurrentUser() user: any) {
    return this.svc.getById(id, user);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update business profile' })
  update(@Param('id') id: string, @Body() body: any, @CurrentUser() user: any) {
    return this.svc.update(id, body, user);
  }

  @Get(':id/dashboard')
  @ApiOperation({ summary: 'Get dashboard metrics for a business' })
  dashboard(@Param('id') id: string, @CurrentUser() user: any) {
    return this.svc.getDashboardMetrics(id, user);
  }
}
