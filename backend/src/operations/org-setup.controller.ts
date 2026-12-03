/**
 * Set-up by organisation type (PLAN_V2 M11). Templates: org-templates.ts; applying: OrgSetupService.
 *
 *   GET  /org/setup/types                                   the types and what each suggests        (org:update)
 *   POST /org/setup/preview {type, branches, departments, language}   what would be added           (org:update)
 *   POST /org/setup/apply   {…same}                         add what is missing                    (org:update)
 */
import { Body, Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { OrgSetupService } from './org-setup.service';
import { ORG_TYPES, TEMPLATES } from './org-templates';

@ApiTags('setup')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('org/setup')
export class OrgSetupController {
  constructor(private readonly setup: OrgSetupService) {}

  @Get('types')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Organisation types and the departments each suggests' })
  types() {
    return ORG_TYPES.map((type) => ({ type, departments: TEMPLATES[type].departments }));
  }

  @Post('preview')
  @RequirePermission('org:update')
  preview(@Body() body: Record<string, unknown>, @Request() req) {
    return this.setup.preview(body ?? {}, req.user);
  }

  @Post('apply')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Add the type’s branches, departments, skills and positions that are not there yet' })
  apply(@Body() body: Record<string, unknown>, @Request() req) {
    return this.setup.apply(body ?? {}, req.user);
  }
}
