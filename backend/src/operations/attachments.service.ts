/**
 * Saves, reads and deletes attachments for one organisation: metadata in PostgreSQL, bytes in the attachment
 * store (disk or object storage), each checked against size and type limits.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Attachment, AttachmentKind, AttachmentOwner, PRIVATE_OWNERS } from './entities/attachment.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { buildStorageKey, safeFileName, sniffMimeType } from './attachment-storage';
import { ATTACHMENT_STORE, AttachmentStore } from './attachment-store';

type CurrentUser = {
  id?: string;
  organizationId?: string;
};

export interface UploadedAttachment {
  originalname: string;
  buffer: Buffer;
  size: number;
}

/**
 * Photographs and documents attached to 5S records.
 *
 * The bytes live in whatever store this deployment is configured for — a local
 * volume or an S3-compatible bucket — under a server-generated key; the row
 * carries the name a person recognises. Nothing a client sends reaches a path
 * or an object name, and every read is filtered by organization: a photograph
 * of one tenant's shop floor must never be reachable from another's session.
 */
@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    @InjectRepository(Attachment) private readonly attachments: Repository<Attachment>,
    @Inject(ATTACHMENT_STORE) private readonly store: AttachmentStore,
  ) {}

  private organizationWhere(user: CurrentUser) {
    if (!user?.organizationId) {
      throw apiError(ErrorCode.AuthOrganizationRequired);
    }

    return { organizationId: user.organizationId };
  }

  async upload(
    file: UploadedAttachment | undefined,
    target: { ownerType: AttachmentOwner; ownerId: string; kind: AttachmentKind; part?: string },
    caption: string | undefined,
    user: CurrentUser,
    // A caller that takes fewer kinds of file than the store (a CV: PDF and Word) names them here.
    options: { only?: readonly string[] } = {},
  ) {
    const where = this.organizationWhere(user);

    if (!file?.buffer?.length) {
      throw apiError(ErrorCode.ValidationFailed, 'file');
    }

    // The declared Content-Type is a hint from the client. What matters is
    // what the bytes actually are.
    const mimeType = sniffMimeType(file.buffer);

    if (!mimeType || (options.only && !options.only.includes(mimeType))) {
      throw apiError(ErrorCode.UnsupportedFileType);
    }

    const storageKey = buildStorageKey(mimeType);
    await this.store.put(storageKey, file.buffer, mimeType);

    const attachment = this.attachments.create({
      ...where,
      ownerType: target.ownerType,
      ownerId: target.ownerId,
      kind: target.kind,
      part: target.part ?? null,
      fileName: safeFileName(file.originalname || 'file'),
      storageKey,
      mimeType,
      sizeBytes: file.size ?? file.buffer.length,
      uploadedBy: user?.id,
      caption: caption?.slice(0, 500),
    });

    return this.attachments.save(attachment);
  }

  /**
   * A record's files. `part` narrows them: a value to that part's, `null` to
   * the record-as-a-whole's, `undefined` not at all.
   */
  findForOwner(ownerType: AttachmentOwner, ownerId: string, user: CurrentUser, part?: string | null) {
    return this.attachments.find({
      where: {
        ...this.organizationWhere(user),
        ownerType,
        ownerId,
        ...(part === undefined ? {} : { part: part === null ? IsNull() : part }),
      },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * One of the organisation's attachments. A private one (a CV) is found only by the service that guards it
   * (`allowPrivate`); to anybody else it does not exist.
   */
  private async findScoped(id: string, user: CurrentUser, allowPrivate = false) {
    const attachment = await this.attachments.findOne({
      where: { ...this.organizationWhere(user), id },
    });

    if (!attachment || (!allowPrivate && PRIVATE_OWNERS.includes(attachment.ownerType))) {
      throw apiError(ErrorCode.ResourceNotFound, 'Attachment');
    }

    return attachment;
  }

  /**
   * The bytes, for streaming back.
   *
   * The key is the one the server generated — a random id plus a known
   * extension — so there is no client-supplied text anywhere in the path or
   * the object name.
   */
  async read(id: string, user: CurrentUser, options: { allowPrivate?: boolean } = {}) {
    const attachment = await this.findScoped(id, user, options.allowPrivate);
    const buffer = await this.store.get(attachment.storageKey);

    return { attachment, buffer };
  }

  /**
   * Which of the organization's attachments have lost their bytes.
   *
   * The question a restore has to answer, asked of the running API because
   * that is where the store is: the production image ships no scripts, and
   * the host cannot see a Docker volume, so the script run from outside
   * reported every photograph as missing. One `exists` per row rather than a
   * read, so a large store is not pulled through the API to answer it.
   */
  async checkStore(user: CurrentUser) {
    const rows = await this.attachments.find({
      where: this.organizationWhere(user),
      order: { createdAt: 'ASC' },
    });
    const missing: Attachment[] = [];

    for (const row of rows) {
      let present = false;
      try {
        present = await this.store.exists(row.storageKey);
      } catch {
        // A store that cannot answer for a row has not shown the row is safe.
      }
      if (!present) missing.push(row);
    }

    return {
      store: this.store.describe(),
      checked: rows.length,
      missing: missing.map((row) => ({
        id: row.id,
        ownerType: row.ownerType,
        ownerId: row.ownerId,
        kind: row.kind,
        fileName: row.fileName,
        storageKey: row.storageKey,
        createdAt: row.createdAt,
      })),
    };
  }

  /**
   * Deletes a file. A task's work documents are locked by their review, which only DeliverablesService knows,
   * so they are removed through it (`allowWorkTask`) and never by the general route.
   */
  async remove(id: string, user: CurrentUser, options: { allowWorkTask?: boolean; allowPrivate?: boolean } = {}) {
    const attachment = await this.findScoped(id, user, options.allowPrivate);
    if (attachment.ownerType === AttachmentOwner.WORK_TASK && !options.allowWorkTask) {
      throw apiError(ErrorCode.AccessDenied);
    }

    await this.attachments.remove(attachment);

    // The row is the record; a leftover file is untidy, not incorrect. Losing
    // the row because the file had already gone would be worse.
    try {
      await this.store.remove(attachment.storageKey);
    } catch {
      this.logger.warn(`Attachment file already gone: ${attachment.storageKey}`);
    }

    return { id, deleted: true };
  }
}
