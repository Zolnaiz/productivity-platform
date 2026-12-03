/**
 * Routes for project templates (PLAN_V2 M2; ProjectTemplatesService). Reading the list is for anybody who reads
 * projects; saving, applying and removing are for whoever creates projects.
 */
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { ProjectTemplatesService } from './project-templates.service';

const uuid = new ParseUUIDPipe();

@ApiTags('project-templates')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller()
export class ProjectTemplatesController {
  constructor(private readonly templates: ProjectTemplatesService) {}

  @Get('project-templates')
  @RequirePermission('projects:read')
  @ApiOperation({ summary: "The organisation's project templates" })
  list(@Request() req) {
    return this.templates.list(req.user);
  }

  @Post('projects/:id/template')
  @RequirePermission('projects:create')
  @ApiOperation({ summary: "Save a project's plan (phases, steps, checklists) as a template" })
  save(@Param('id', uuid) id: string, @Body() body: { name?: unknown }, @Request() req) {
    return this.templates.saveFrom(id, body ?? {}, req.user);
  }

  @Post('project-templates/:id/apply')
  @RequirePermission('projects:create')
  @ApiOperation({ summary: 'Start a new project from a template, its dates moved to the start day' })
  apply(@Param('id', uuid) id: string, @Body() body: { name?: unknown; startDate?: unknown }, @Request() req) {
    return this.templates.apply(id, body ?? {}, req.user);
  }

  @Delete('project-templates/:id')
  @RequirePermission('projects:create')
  @ApiOperation({ summary: 'Remove a template; projects made from it stay' })
  remove(@Param('id', uuid) id: string, @Request() req) {
    return this.templates.remove(id, req.user);
  }
}
