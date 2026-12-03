/**
 * Skills (PLAN_V2 M4). Rules: skills.ts; loading and saving: SkillsService.
 *
 *   GET    /skills/catalog                    the organisation's skills, by group           (people:read)
 *   POST   /skills/catalog {name, group, description}   add one                             (org:update)
 *   DELETE /skills/catalog/:id                remove one; people keep their levels           (org:update)
 *   GET    /skills/positions                  what each position needs                       (people:read)
 *   PUT    /skills/positions {position, requirements, jobFamily, description}   set it (org:update)
 *   POST   /skills/positions/grade {position, factors}   propose a grade for approval (people:update)
 *   GET    /skills/levels                     the standards of Q1-Q5                         (people:read)
 *   PUT    /skills/levels [..five..]          change them                                    (org:update)
 *   GET    /skills/gaps                       gaps and training needs (managers: all; others: own)  (people:read)
 *   GET    /skills/search?skill=&minLevel=    who can do what                                (people:read)
 */
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { SkillsService } from './skills.service';

@ApiTags('skills')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('skills')
export class SkillsController {
  constructor(private readonly skills: SkillsService) {}

  @Get('catalog')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "The organisation's skills, by group A-D" })
  catalog(@Request() req) {
    return this.skills.listCatalog(req.user);
  }

  @Post('catalog')
  @RequirePermission('org:update')
  addToCatalog(@Body() body: Record<string, unknown>, @Request() req) {
    return this.skills.addToCatalog(body, req.user);
  }

  @Delete('catalog/:id')
  @RequirePermission('org:update')
  removeFromCatalog(@Param('id', new ParseUUIDPipe()) id: string, @Request() req) {
    return this.skills.removeFromCatalog(id, req.user);
  }

  @Get('positions')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'The skills and levels each position needs' })
  positions(@Request() req) {
    return this.skills.listPositions(req.user);
  }

  @Put('positions')
  @RequirePermission('org:update')
  setPosition(@Body() body: Record<string, unknown>, @Request() req) {
    return this.skills.setPosition(body ?? {}, req.user);
  }

  @Get('description-template')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "The headings of the organisation's job description template" })
  descriptionTemplate(@Request() req) {
    return this.skills.descriptionTemplate(req.user);
  }

  @Put('description-template')
  @RequirePermission('org:update')
  @ApiOperation({ summary: "Set the headings every position's description should have" })
  setDescriptionTemplate(@Body() body: Record<string, unknown>, @Request() req) {
    return this.skills.setDescriptionTemplate(body ?? {}, req.user);
  }

  @Post('positions/grade')
  @RequirePermission('people:update')
  @ApiOperation({ summary: 'Propose a grade for a position from six factors; it waits for approval' })
  proposeGrade(@Body() body: { position?: unknown; factors?: unknown }, @Request() req) {
    return this.skills.proposeGrade(body ?? {}, req.user);
  }

  @Get('levels')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'What each employee level Q1-Q5 stands for' })
  levels(@Request() req) {
    return this.skills.levels(req.user);
  }

  @Put('levels')
  @RequirePermission('org:update')
  setLevels(@Body() body: unknown, @Request() req) {
    return this.skills.setLevels(body, req.user);
  }

  @Get('gaps')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Where people fall short of their position, and the training needs it adds up to' })
  gaps(@Request() req) {
    return this.skills.gaps(req.user);
  }

  @Get('search')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Who has a skill at a level or above, strongest first' })
  search(@Query('skill') skill = '', @Query('minLevel') minLevel = '1', @Request() req) {
    return this.skills.search(String(skill).slice(0, 60), Number(minLevel) || 1, req.user);
  }
}
