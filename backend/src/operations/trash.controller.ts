/**
 * Routes for the 30-day trash (PLAN_V2 M2; TrashService). Whoever may delete a task sees the trash and restores
 * tasks; restoring a project needs the right to delete projects, the same right that put it there.
 */
import { Controller, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { TrashService } from './trash.service';

const uuid = new ParseUUIDPipe();

@ApiTags('trash')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('trash')
export class TrashController {
  constructor(private readonly trash: TrashService) {}

  @Get()
  @RequirePermission('tasks:delete')
  @ApiOperation({ summary: 'Projects and tasks deleted in the last 30 days' })
  list(@Request() req) {
    return this.trash.list(req.user);
  }

  @Post('projects/:id/restore')
  @RequirePermission('projects:delete')
  @ApiOperation({ summary: 'Bring a deleted project back' })
  restoreProject(@Param('id', uuid) id: string, @Request() req) {
    return this.trash.restoreProject(id, req.user);
  }

  @Post('tasks/:id/restore')
  @RequirePermission('tasks:delete')
  @ApiOperation({ summary: 'Bring a deleted task back; its project must not be in the trash' })
  restoreTask(@Param('id', uuid) id: string, @Request() req) {
    return this.trash.restoreTask(id, req.user);
  }
}
