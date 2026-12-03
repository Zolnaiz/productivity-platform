/**
 * A person's CV file (PLAN_V2 M4; cv-file.service.ts): read it as its owner or as somebody who manages people, add
 * or remove one's own. Downloads carry the same headers as other attachments, so a stored file is saved, never
 * rendered in this origin.
 */
import {
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { MAX_ATTACHMENT_BYTES } from './attachment-storage';
import type { UploadedAttachment } from './attachments.service';
import { CvFileService } from './cv-file.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';

const uuid = new ParseUUIDPipe();

@ApiTags('people')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('people')
export class CvFileController {
  constructor(private readonly cvFiles: CvFileService) {}

  @Post('cv-file')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Add my CV file (PDF or Word), replacing the one before' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } }))
  upload(@UploadedFile() file: UploadedAttachment | undefined, @Request() req) {
    return this.cvFiles.upload(file, req.user);
  }

  @Delete('cv-file/:id')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Remove my CV file' })
  remove(@Param('id', uuid) id: string, @Request() req) {
    return this.cvFiles.remove(id, req.user);
  }

  @Get(':userId/cv-file')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "A person's CV file, if any (own, or people:update)" })
  file(@Param('userId', uuid) userId: string, @Request() req) {
    return this.cvFiles.file(userId, req.user);
  }

  @Get(':userId/cv-file/:id')
  @RequirePermission('people:read')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: "Download a person's CV file; opening somebody else's is audit-logged" })
  async download(@Param('userId', uuid) userId: string, @Param('id', uuid) id: string, @Request() req, @Res() response: Response) {
    const { attachment, buffer } = await this.cvFiles.read(userId, id, req.user);
    response.setHeader('Content-Type', attachment.mimeType);
    response.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(attachment.fileName)}"`);
    response.send(buffer);
  }
}
