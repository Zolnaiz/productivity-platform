/**
 * Remarks on a task (rules: task-comments.service.ts). Each answers with the task's remarks, oldest first.
 *
 *   GET    /tasks/:id/comments                 read them        (tasks:read)
 *   POST   /tasks/:id/comments {text}          write one        (tasks:read: whoever can open the task may ask about it)
 *   DELETE /tasks/:id/comments/:commentId      take one back    (tasks:read, and the author's own or tasks:delete)
 */
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { TaskCommentsService } from './task-comments.service';

const uuid = new ParseUUIDPipe();

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('tasks/:id/comments')
export class TaskCommentsController {
  constructor(private readonly comments: TaskCommentsService) {}

  @Get()
  @RequirePermission('tasks:read')
  @ApiOperation({ summary: "A task's comments, oldest first" })
  list(@Param('id', uuid) id: string, @Request() req) {
    return this.comments.list(id, req.user);
  }

  @Post()
  @RequirePermission('tasks:read')
  @ApiOperation({ summary: 'Write a comment on a task; its holder and its giver are told' })
  add(@Param('id', uuid) id: string, @Body() body: { text?: unknown }, @Request() req) {
    return this.comments.add(id, body?.text, req.user);
  }

  @Delete(':commentId')
  @RequirePermission('tasks:read')
  @ApiOperation({ summary: 'Take a comment back' })
  remove(@Param('id', uuid) id: string, @Param('commentId', uuid) commentId: string, @Request() req) {
    return this.comments.remove(id, commentId, req.user);
  }
}
