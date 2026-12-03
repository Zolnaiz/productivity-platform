/**
 * Photo evidence: upload check, download and delete of attachments (red tags, ideas, fixes). Files live in the
 * attachment store; the database keeps only metadata. attachmentTooLarge maps the upload limit to an ApiError.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AttachmentsService, UploadedAttachment } from './attachments.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { MAX_ATTACHMENT_BYTES, parseAttachmentPart, parseAttachmentTarget } from './attachment-storage';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { AttachmentOwner, PRIVATE_OWNERS } from './entities/attachment.entity';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';

@ApiTags('attachments')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post()
  @RequirePermission('attachments:create')
  @UseInterceptors(
    FileInterceptor('file', {
      // Held in memory so the bytes can be sniffed before anything is written.
      // The cap keeps that safe; a 5S photograph is well under it.
      limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 },
    }),
  )
  upload(
    @UploadedFile() file: UploadedAttachment | undefined,
    @Body() body: Record<string, unknown>,
    @Request() request: { user?: { id?: string; organizationId?: string } },
  ) {
    const target = {
      ...parseAttachmentTarget(body.ownerType, body.ownerId, body.kind),
      part: parseAttachmentPart(body.part),
    };
    const caption = typeof body.caption === 'string' ? body.caption : undefined;
    // A task's work documents go through /tasks/:id/deliverables, which knows whether the review has locked them.
    // A CV goes through /people/cv-file, which knows whose it is.
    if (target.ownerType === AttachmentOwner.WORK_TASK || PRIVATE_OWNERS.includes(target.ownerType)) throw apiError(ErrorCode.AccessDenied);

    return this.attachments.upload(file, target, caption, request.user ?? {});
  }

  @Get()
  @RequirePermission('attachments:read')
  list(
    @Query('ownerType') ownerType: string,
    @Query('ownerId') ownerId: string,
    @Request() request: { user?: { id?: string; organizationId?: string } },
    // Absent: every file of the record. Empty: the record as a whole only.
    // A value: the files of that part.
    @Query('part') part?: string,
  ) {
    const target = parseAttachmentTarget(ownerType, ownerId, undefined);
    if (PRIVATE_OWNERS.includes(target.ownerType)) throw apiError(ErrorCode.AccessDenied);
    const only = part === undefined ? undefined : (parseAttachmentPart(part) ?? null);

    return this.attachments.findForOwner(target.ownerType, target.ownerId, request.user ?? {}, only);
  }

  /**
   * Whether every attachment still has its bytes - after a restore, above all.
   *
   * Declared before `:id/file` only for readability; the paths do not overlap.
   */
  @Get('check')
  @RequirePermission('attachments:check')
  check(@Request() request: { user?: { id?: string; organizationId?: string } }) {
    return this.attachments.checkStore(request.user ?? {});
  }

  /**
   * Streams the bytes back.
   *
   * `Content-Disposition: attachment` and a locked-down CSP mean a stored PDF
   * or image is downloaded rather than rendered in this origin, so an upload
   * cannot become a script running against a signed-in session.
   */
  @Get(':id/file')
  @RequirePermission('attachments:read')
  @Header('Cache-Control', 'private, max-age=3600')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @Header('X-Content-Type-Options', 'nosniff')
  async file(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Request() request: { user?: { id?: string; organizationId?: string } },
    @Res() response: Response,
  ) {
    const { attachment, buffer } = await this.attachments.read(id, request.user ?? {});

    response.setHeader('Content-Type', attachment.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(attachment.fileName)}"`,
    );
    response.send(buffer);
  }

  @Delete(':id')
  @RequirePermission('attachments:delete')
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Request() request: { user?: { id?: string; organizationId?: string } },
  ) {
    return this.attachments.remove(id, request.user ?? {});
  }
}

/** Re-exported so the module can register the same limit multer enforces. */
export const attachmentTooLarge = () => apiError(ErrorCode.FileTooLarge);
