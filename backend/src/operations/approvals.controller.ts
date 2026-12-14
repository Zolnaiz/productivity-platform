/**
 * Requests and decisions (PLAN_V2 M1). Rules: approvals.ts; flow: ApprovalsService.
 *
 *   GET    /requests                       my requests, and those for me to decide (with a count)   (requests:use)
 *   POST   /requests {type, ...}           ask: a skill {name, level}, or work past the limit
 *                                          {taskId, assigneeId}; work across departments is asked
 *                                          for by /tasks itself                                       (requests:use)
 *   POST   /requests/:id/approve {note}    approve; the change is made then                           (requests:use)
 *   POST   /requests/:id/return {note}     send back with a reason                                    (requests:use)
 *   POST   /requests/:id/cancel            the requester takes it back                                (requests:use)
 *   GET    /requests/matrix                who decides each type                                      (requests:use)
 *   PUT    /requests/matrix                change it                                                  (org:update)
 *   GET    /requests/committee             the committee's members                                    (requests:use)
 *   PUT    /requests/committee {members}   set them (a committee step votes; approvals.ts)            (org:update)
 * Whether the caller is the requester or the approver is checked by the service, not by the role.
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { ASKABLE_REQUEST_TYPES, RequestType } from './approvals';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { ApprovalsService } from './approvals.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';

const uuid = new ParseUUIDPipe();
const noteOf = (body: { note?: unknown }) => (typeof body?.note === 'string' ? body.note : undefined);

@ApiTags('requests')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('requests')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  @RequirePermission('requests:use')
  @ApiOperation({ summary: 'My requests and the ones waiting for my decision' })
  list(@Request() req) {
    return this.approvals.list(req.user);
  }

  @Get('matrix')
  @RequirePermission('requests:use')
  @ApiOperation({ summary: 'Who decides each kind of request' })
  matrix(@Request() req) {
    return this.approvals.getMatrix(req.user);
  }

  @Put('matrix')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Change who decides each kind of request' })
  setMatrix(@Body() body: Record<string, unknown>, @Request() req) {
    return this.approvals.setMatrix(body ?? {}, req.user);
  }

  @Get('steps')
  @RequirePermission('requests:use')
  @ApiOperation({ summary: 'The earlier step (a recommendation) of each kind of request, if any' })
  steps(@Request() req) {
    return this.approvals.getSteps(req.user);
  }

  @Put('steps')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Set or clear the earlier step of each kind of request' })
  setSteps(@Body() body: Record<string, unknown>, @Request() req) {
    return this.approvals.setSteps(body ?? {}, req.user);
  }

  @Get('committee')
  @RequirePermission('requests:use')
  @ApiOperation({ summary: 'The members of the committee that decides a committee step' })
  committee(@Request() req) {
    return this.approvals.getCommittee(req.user);
  }

  @Put('committee')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Set the committee’s members' })
  setCommittee(@Body() body: { members?: unknown }, @Request() req) {
    return this.approvals.setCommittee(body ?? {}, req.user);
  }

  @Post()
  @RequirePermission('requests:use')
  @ApiOperation({ summary: 'Ask for a skill on my profile, or for work past the organisation’s limit' })
  create(@Body() body: Record<string, unknown>, @Request() req) {
    const type = String(body?.type) as RequestType;
    // Promotions, credit spending and job grades come only through the service that checks them (approvals.ts).
    if (!ASKABLE_REQUEST_TYPES.includes(type)) throw apiError(ErrorCode.ValidationFailed, 'type');
    return this.approvals.create(type, body ?? {}, req.user);
  }

  @Post(':id/approve')
  @RequirePermission('requests:use')
  approve(@Param('id', uuid) id: string, @Body() body: { note?: unknown }, @Request() req) {
    return this.approvals.approve(id, noteOf(body), req.user);
  }

  @Post(':id/return')
  @RequirePermission('requests:use')
  returnRequest(@Param('id', uuid) id: string, @Body() body: { note?: unknown }, @Request() req) {
    return this.approvals.returnRequest(id, noteOf(body), req.user);
  }

  @Post(':id/cancel')
  @RequirePermission('requests:use')
  cancel(@Param('id', uuid) id: string, @Request() req) {
    return this.approvals.cancel(id, req.user);
  }
}
