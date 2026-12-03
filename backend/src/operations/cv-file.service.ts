/**
 * A person's CV file (PLAN_V2 M4; rules in cv-file.ts). Kept in the attachment store as owner type person_cv, which
 * the general attachment routes refuse; this service is the only way in. The owner adds (replacing the old one) and
 * removes it; somebody who manages people (people:update) may open it, and each such opening of another person's CV
 * is written to the audit log, as for pay data (pay.service.ts).
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLogService } from '../audit/audit-log.service';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { AttachmentsService, UploadedAttachment } from './attachments.service';
import { CV_MIME_TYPES, cvFileAccess, cvFilesToDrop } from './cv-file';
import { AttachmentKind, AttachmentOwner } from './entities/attachment.entity';

type CurrentUser = { id?: string; organizationId?: string; role?: string; name?: string };

@Injectable()
export class CvFileService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly attachments: AttachmentsService,
    private readonly audit: AuditLogService,
  ) {}

  /** What the viewer may do with this person's CV file; refused when nothing, or the person is not in the organisation. */
  private async access(userId: string, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const access = cvFileAccess(user.id, userId, hasPermission(user.role, 'people:update'));
    if (!access) throw apiError(ErrorCode.AccessDenied);
    const member = await this.users.findOne({ where: { id: userId, organizationId: user.organizationId }, select: ['id'] });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    return access;
  }

  /** The file rows, newest first; only what a list needs. */
  private async rows(userId: string, user: CurrentUser) {
    const files = await this.attachments.findForOwner(AttachmentOwner.PERSON_CV, userId, user);
    return files.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /** The person's CV file, if any: `{file: {id, fileName, mimeType, sizeBytes, createdAt} | null, canChange}`. */
  async file(userId: string, user: CurrentUser) {
    const access = await this.access(userId, user);
    const [newest] = await this.rows(userId, user);
    return {
      file: newest ? { id: newest.id, fileName: newest.fileName, mimeType: newest.mimeType, sizeBytes: newest.sizeBytes, createdAt: newest.createdAt } : null,
      canChange: access === 'own',
    };
  }

  /** Adds my CV file (PDF or Word); the one before it is removed once the new one is safely stored. */
  async upload(file: UploadedAttachment | undefined, user: CurrentUser) {
    const me = user?.id ?? '';
    await this.access(me, user);
    await this.attachments.upload(
      file,
      { ownerType: AttachmentOwner.PERSON_CV, ownerId: me, kind: AttachmentKind.CV },
      undefined,
      user,
      { only: CV_MIME_TYPES },
    );
    for (const old of cvFilesToDrop(await this.rows(me, user))) {
      await this.attachments.remove(old.id, user, { allowPrivate: true });
    }
    return this.file(me, user);
  }

  /** Removes my CV file. */
  async remove(id: string, user: CurrentUser) {
    const me = user?.id ?? '';
    await this.access(me, user);
    if (!(await this.rows(me, user)).some((row) => row.id === id)) throw apiError(ErrorCode.ResourceNotFound, 'Attachment');
    await this.attachments.remove(id, user, { allowPrivate: true });
    return this.file(me, user);
  }

  /** The bytes of a person's CV file; opening somebody else's is audit-logged. */
  async read(userId: string, id: string, user: CurrentUser) {
    const access = await this.access(userId, user);
    const { attachment, buffer } = await this.attachments.read(id, user, { allowPrivate: true });
    if (attachment.ownerType !== AttachmentOwner.PERSON_CV || attachment.ownerId !== userId) throw apiError(ErrorCode.ResourceNotFound, 'Attachment');
    if (access === 'read') {
      await this.audit.record({
        organizationId: user.organizationId!,
        actorId: user.id,
        actorName: user.name,
        actorRole: user.role,
        module: 'people',
        action: 'read',
        targetId: userId,
        method: 'GET',
        route: '/people/:userId/cv-file/:id',
        statusCode: 200,
        severity: 'warning',
      });
    }
    return { attachment, buffer };
  }
}
