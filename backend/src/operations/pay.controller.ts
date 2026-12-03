/**
 * Pay structure (PLAN_V2 M9). Rules: pay.ts; flow and the read log: PayService.
 *
 *   GET /pay/bands         every band, for HR and authorised management          (org:update)
 *   PUT /pay/bands {band}  set one band                                          (org:update)
 *   GET /pay/mine          the bands that apply to me (level, position's grade)   (people:read)
 * Every read is written to the audit log.
 */
import { Body, Controller, Get, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { PayService } from './pay.service';

@ApiTags('pay')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('pay')
export class PayController {
  constructor(private readonly pay: PayService) {}

  @Get('bands')
  @RequirePermission('org:update')
  @ApiOperation({ summary: "The organisation's own pay bands per level and grade (reference, not market pay)" })
  bands(@Request() req) {
    return this.pay.all(req.user);
  }

  @Put('bands')
  @RequirePermission('org:update')
  setBand(@Body() body: Record<string, unknown>, @Request() req) {
    return this.pay.setBand(body ?? {}, req.user);
  }

  @Get('mine')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'The pay bands that apply to me' })
  mine(@Request() req) {
    return this.pay.mine(req.user);
  }
}
