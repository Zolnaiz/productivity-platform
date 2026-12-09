import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { RequirePermission } from '../shared/decorators/permissions.decorator';

/**
 * Somebody's own inbox, and their choice of which notifications also go by e-mail.
 *
 * Every inbox route here is about the person asking and nobody else, which is why
 * none of them takes a user id: an inbox that can be addressed by identifier
 * is an inbox somebody else can read. The one exception is read receipts for a
 * task, for whoever gives out work (tasks:create): whether the people told about
 * it have read it, never what else is in their inbox. The push-device routes keep the phones that get the same
 * notices by push (push.service.ts); they too are only ever the asker's own.
 */
@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly push: PushService,
  ) {}

  /** Whether this server sends pushes, so the phone asks for permission only when it would be used. */
  @Get('push-status')
  @RequirePermission('notifications:read')
  pushStatus() {
    return { enabled: this.push.enabled };
  }

  /** Keeps this phone's FCM token for the person signed in on it. */
  @Post('push-devices')
  @RequirePermission('notifications:update')
  registerDevice(@Body() body: Record<string, unknown>, @Request() req) {
    return this.push.register(body ?? {}, req.user);
  }

  /** Forgets this phone's token when the person signs out on it. */
  @Post('push-devices/forget')
  @RequirePermission('notifications:update')
  forgetDevice(@Body() body: Record<string, unknown>, @Request() req) {
    return this.push.forget(body ?? {}, req.user);
  }

  @Get()
  @RequirePermission('notifications:read')
  findMine(@Request() req, @Query('limit') limit?: string) {
    return this.notifications.findMine(req.user, limit ? Number(limit) : undefined);
  }

  @Get('unread-count')
  @RequirePermission('notifications:read')
  async unreadCount(@Request() req) {
    return { unread: await this.notifications.countUnread(req.user) };
  }

  @Get('preferences')
  @RequirePermission('notifications:read')
  preferences(@Request() req) {
    return this.notifications.preferences(req.user);
  }

  @Put('preferences')
  @RequirePermission('notifications:update')
  setPreferences(@Body() body: Record<string, unknown>, @Request() req) {
    return this.notifications.setPreferences(body ?? {}, req.user);
  }

  @Get('receipts/task/:taskId')
  @RequirePermission('tasks:create')
  receipts(@Param('taskId', new ParseUUIDPipe()) taskId: string, @Request() req) {
    return this.notifications.receiptsForTask(taskId, req.user);
  }

  @Patch('read-all')
  @RequirePermission('notifications:update')
  markAllRead(@Request() req) {
    return this.notifications.markAllRead(req.user);
  }

  @Patch(':id/read')
  @RequirePermission('notifications:update')
  markRead(@Param('id') id: string, @Request() req) {
    return this.notifications.markRead(id, req.user);
  }
}
