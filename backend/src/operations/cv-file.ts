/**
 * A person's CV as a file (PLAN_V2 M4), beside the CV they write in fields (credentials.ts). It is personal data, so
 * it is not an ordinary attachment: only its owner adds and removes it, and besides them only somebody who manages
 * people (people:update) may open it - every such opening is audit-logged (CvFileService). The general attachment
 * routes refuse it (attachments.controller.ts, attachments.service.ts PRIVATE_OWNERS).
 *
 * Pure rules; CvFileService applies them; cv-file.spec.ts states them.
 */

/** PDF and Word only: a CV is a document, not a photograph or a spreadsheet. */
export const CV_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

/** A person keeps one CV file: a new one replaces the old. */
export const MAX_CV_FILES = 1;

/** own: add, replace, remove and open; read: open only; null: not even see that it exists. */
export type CvFileAccess = 'own' | 'read' | null;

export const cvFileAccess = (viewerId: string | undefined, ownerId: string, managesPeople: boolean): CvFileAccess => {
  if (viewerId && viewerId === ownerId) return 'own';
  return managesPeople ? 'read' : null;
};

export const isCvType = (mimeType: string) => (CV_MIME_TYPES as readonly string[]).includes(mimeType);

/** The files to drop after a new one is added: all but the newest MAX_CV_FILES. */
export const cvFilesToDrop = <T extends { id: string; createdAt: Date | string }>(files: T[]): T[] =>
  [...files].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(MAX_CV_FILES);
