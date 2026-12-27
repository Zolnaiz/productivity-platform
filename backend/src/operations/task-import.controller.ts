/** POST /tasks/import - many tasks from one CSV or Excel file (org:update). See task-import.service.ts. */
import { Body, Controller, HttpCode, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { TaskImportDto } from './dto/task-import.dto';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { TaskImportService } from './task-import.service';

@ApiTags('operations')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('tasks/import')
export class TaskImportController {
  constructor(private readonly imports: TaskImportService) {}

  @Post()
  @HttpCode(200)
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Bring in tasks from a file; with dryRun, only say what each line comes to' })
  importTasks(@Body() body: TaskImportDto, @Request() req) {
    return this.imports.importTasks(body.rows, req.user, body.dryRun ?? false);
  }
}
