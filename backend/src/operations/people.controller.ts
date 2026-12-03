/**
 * People's cards, the organisation map and directives (PLAN_V2 M4, M12, M13, M14).
 *
 *   GET    /people/cards                       every member's card, as the viewer may see it     (people:read)
 *   PATCH  /people/:userId/profile             capacity, skills, team, badge no. / own age       (people:read; service checks)
 *
 *   GET    /org/map                            branches → departments → teams → people + cards    (people:read)
 *   POST   /org/branches {name}                add a building                                     (org:update)
 *   PATCH  /org/branches/:id {name}            rename it                                          (org:update)
 *   DELETE /org/branches/:id                   remove it; its departments stay, unbranched        (org:update)
 *   PATCH  /org/departments/:id {branchId}     put a department in a branch                       (org:update)
 *   POST   /org/teams {departmentId, name}     add a standing team                                (org:update)
 *   PATCH  /org/teams/:id {name}               rename it                                          (org:update)
 *   DELETE /org/teams/:id                      remove it; its people stay, with no team           (org:update)
 *   PATCH  /org/people/:userId {teamId|departmentId}  move a person                               (org:update)
 *   PUT    /org/settings {showAge}             whether cards may show age at all                  (org:update)
 *
 *   GET    /directives                         the boss: all; a manager: theirs                   (directives:read)
 *   POST   /directives {title, description, dueDate, assigneeId}   give one                       (directives:create)
 *   POST   /directives/:id/accept              the manager accepts it                             (directives:read)
 *   PUT    /directives/:id/projects/:projectId {linked}   link or unlink a project                (directives:read)
 *   POST   /directives/:id/done                either side marks it done                          (directives:read)
 */
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { DirectivesService } from './directives.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { OrgService } from './org.service';
import { PeopleService, ProfileInput } from './people.service';
import { AssignmentHistoryService } from './assignment-history.service';

const uuid = new ParseUUIDPipe();

@ApiTags('people')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller()
export class PeopleController {
  constructor(
    private readonly people: PeopleService,
    private readonly org: OrgService,
    private readonly directives: DirectivesService,
    private readonly assignmentHistory: AssignmentHistoryService,
  ) {}

  @Get('people/cards')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "Every member's card: level, skills, workload and feeling as the viewer may see them" })
  cards(@Request() req) {
    return this.people.cards(req.user);
  }

  @Get('people/:userId/history')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "Where a person has worked: positions, departments and teams over time (own, or people:update)" })
  history(@Param('userId', uuid) userId: string, @Request() req) {
    return this.assignmentHistory.forPerson(userId, req.user);
  }

  @Patch('people/:userId/profile')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "Change a work profile (a manager) or one's own age settings (the person)" })
  updateProfile(@Param('userId', uuid) userId: string, @Body() body: ProfileInput, @Request() req) {
    return this.people.updateProfile(userId, body ?? {}, req.user);
  }

  @Get('org/map')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'The organisation as branches, departments, teams and people' })
  map(@Request() req) {
    return this.org.map(req.user);
  }

  @Post('org/branches')
  @RequirePermission('org:update')
  addBranch(@Body() body: { name?: unknown }, @Request() req) {
    return this.org.addBranch(body, req.user);
  }

  @Patch('org/branches/:id')
  @RequirePermission('org:update')
  renameBranch(@Param('id', uuid) id: string, @Body() body: { name?: unknown }, @Request() req) {
    return this.org.renameBranch(id, body, req.user);
  }

  @Delete('org/branches/:id')
  @RequirePermission('org:update')
  removeBranch(@Param('id', uuid) id: string, @Request() req) {
    return this.org.removeBranch(id, req.user);
  }

  @Patch('org/departments/:id')
  @RequirePermission('org:update')
  placeDepartment(@Param('id', uuid) id: string, @Body() body: { branchId?: string | null }, @Request() req) {
    return this.org.placeDepartment(id, body, req.user);
  }

  @Post('org/teams')
  @RequirePermission('org:update')
  addTeam(@Body() body: { departmentId?: string; name?: unknown }, @Request() req) {
    return this.org.addTeam(body, req.user);
  }

  @Patch('org/teams/:id')
  @RequirePermission('org:update')
  renameTeam(@Param('id', uuid) id: string, @Body() body: { name?: unknown }, @Request() req) {
    return this.org.renameTeam(id, body, req.user);
  }

  @Delete('org/teams/:id')
  @RequirePermission('org:update')
  removeTeam(@Param('id', uuid) id: string, @Request() req) {
    return this.org.removeTeam(id, req.user);
  }

  @Patch('org/people/:userId')
  @RequirePermission('org:update')
  movePerson(@Param('userId', uuid) userId: string, @Body() body: { departmentId?: string | null; teamId?: string | null }, @Request() req) {
    return this.org.movePerson(userId, body ?? {}, req.user);
  }

  @Put('org/settings')
  @RequirePermission('org:update')
  settings(@Body() body: { showAge?: unknown }, @Request() req) {
    return this.org.setShowAge(body?.showAge === true, req.user);
  }

  @Get('directives')
  @RequirePermission('directives:read')
  listDirectives(@Request() req) {
    return this.directives.list(req.user);
  }

  @Get('directives/indicators')
  @RequirePermission('directives:read')
  directiveIndicators(@Request() req) {
    return this.directives.indicatorChoices(req.user);
  }

  @Put('directives/:id/indicators/:indicatorId')
  @RequirePermission('directives:read')
  linkIndicator(
    @Param('id', uuid) id: string,
    @Param('indicatorId', uuid) indicatorId: string,
    @Body() body: { linked?: unknown },
    @Request() req,
  ) {
    return this.directives.linkIndicator(id, indicatorId, body?.linked !== false, req.user);
  }

  @Post('directives')
  @RequirePermission('directives:create')
  createDirective(@Body() body: Record<string, unknown>, @Request() req) {
    return this.directives.create(body ?? {}, req.user);
  }

  @Post('directives/:id/accept')
  @RequirePermission('directives:read')
  acceptDirective(@Param('id', uuid) id: string, @Request() req) {
    return this.directives.accept(id, req.user);
  }

  @Put('directives/:id/projects/:projectId')
  @RequirePermission('directives:read')
  linkProject(
    @Param('id', uuid) id: string,
    @Param('projectId', uuid) projectId: string,
    @Body() body: { linked?: unknown },
    @Request() req,
  ) {
    return this.directives.link(id, projectId, body?.linked !== false, req.user);
  }

  @Post('directives/:id/done')
  @RequirePermission('directives:read')
  finishDirective(@Param('id', uuid) id: string, @Request() req) {
    return this.directives.finish(id, req.user);
  }
}
