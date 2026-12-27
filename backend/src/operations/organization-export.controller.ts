/**
 *   POST /organization-export   everything the organization has recorded, as a ZIP   (organization:export, the owner)
 *
 * A POST although it changes nothing: AuditLogInterceptor records every POST, and who took the whole record away is
 * the entry an organization would most want to find.
 */
import { Controller, Header, HttpCode, Logger, Post, Request, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { OrganizationExportService } from './organization-export.service';

/** A download that takes no bytes for this long is given up, and with it the database snapshot it holds. */
const STALLED_MS = 2 * 60_000;

@ApiTags('organizations')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('organization-export')
export class OrganizationExportController {
  private readonly logger = new Logger(OrganizationExportController.name);

  constructor(private readonly exports: OrganizationExportService) {}

  @Post()
  @HttpCode(200)
  @RequirePermission('organization:export')
  // It reads every table: a few tries are plenty for a person, and a loop must not keep the database busy.
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: "The organization's whole record as a ZIP of CSV files and attachments; private notes and anonymous answers left out" })
  async download(@Request() req, @Res() response: Response) {
    const organizationId = req.user?.organizationId;
    const name = await this.exports.nameOf(organizationId);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', `attachment; filename="organization-export-${new Date().toISOString().slice(0, 10)}.zip"`);
    response.setTimeout(STALLED_MS, () => response.destroy());
    try {
      await this.exports.write(organizationId, name, response);
    } catch (error) {
      // The headers are gone, so there is no error page to send: the broken connection is what tells the browser.
      // Not thrown on, so that the attempt still reaches the audit log.
      this.logger.error(`Export of organization ${organizationId} was not finished: ${(error as Error).message}`);
      response.destroy();
    }
  }
}
