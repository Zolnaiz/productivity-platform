/**
 * Development (PLAN_V2 M8). Rules: development.ts; flow: DevelopmentService. `userId` left out means oneself;
 * somebody else's needs people:update, which the service checks.
 *
 *   GET   /development/plan?userId=              goals, 70-20-10 mix, goals suggested from skill gaps   (people:read)
 *   POST  /development/plan {…goal, userId?}     add a goal                                             (people:read)
 *   PATCH /development/goals/:id {status|outcome|verified|remove}   change one                          (people:read)
 *   GET   /development/credits?userId=           ledger, balance, rules                                 (people:read)
 *   GET   /development/credits/team              everybody's balance                                    (people:update)
 *   POST  /development/credits/spend {title, amount, reason}   ask to spend (approval matrix)           (people:read)
 *   POST  /development/credits/award {month}     run the month's awards now                             (org:update)
 *   POST  /development/credits/grant/:userId {amount, note}    grant credits                            (org:update)
 *   POST  /development/credits/reverse/:entryId  undo a line by its opposite                            (org:update)
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { DevelopmentService } from './development.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';

const uuid = new ParseUUIDPipe();
const optionalUser = (userId?: unknown) => (typeof userId === 'string' && /^[0-9a-fA-F-]{36}$/.test(userId) ? userId : undefined);

@ApiTags('development')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('development')
export class DevelopmentController {
  constructor(private readonly development: DevelopmentService) {}

  @Get('plan')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'The individual development plan: goals, 70-20-10 mix, suggestions from skill gaps' })
  plan(@Query('userId') userId: string | undefined, @Request() req) {
    return this.development.plan(optionalUser(userId), req.user);
  }

  @Post('plan')
  @RequirePermission('people:read')
  addGoal(@Body() body: Record<string, unknown>, @Request() req) {
    return this.development.addGoal(optionalUser(body?.userId), body ?? {}, req.user);
  }

  @Patch('goals/:id')
  @RequirePermission('people:read')
  updateGoal(@Param('id', uuid) id: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.development.updateGoal(id, body ?? {}, req.user);
  }

  @Get('credits/team')
  @RequirePermission('people:update')
  team(@Request() req) {
    return this.development.team(req.user);
  }

  @Get('credits')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'A credit ledger, its balance and the rules it follows' })
  credits(@Query('userId') userId: string | undefined, @Request() req) {
    return this.development.credits(optionalUser(userId), req.user);
  }

  @Post('credits/spend')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Ask to spend credits on development; decided through the approval matrix' })
  spend(@Body() body: Record<string, unknown>, @Request() req) {
    return this.development.askToSpend(body ?? {}, req.user);
  }

  @Post('credits/award')
  @RequirePermission('org:update')
  award(@Body() body: { month?: unknown }, @Request() req) {
    return this.development.awardNow(body?.month, req.user);
  }

  @Post('credits/grant/:userId')
  @RequirePermission('org:update')
  grant(@Param('userId', uuid) userId: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.development.grant(userId, body ?? {}, req.user);
  }

  @Post('credits/reverse/:entryId')
  @RequirePermission('org:update')
  reverse(@Param('entryId', uuid) entryId: string, @Request() req) {
    return this.development.reverse(entryId, req.user);
  }
}
