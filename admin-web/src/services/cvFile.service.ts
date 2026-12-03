/**
 * API client for a person's CV file (PLAN_V2 M4; backend operations/cv-file.controller.ts). The person adds,
 * replaces and removes their own; a manager of people downloads it, and the server audit-logs that. The demo
 * workspace has no server and keeps no CV file.
 */
import { api, isDemoMode, unwrapApiResponse } from './api';

export interface CvFileRow {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface CvFileView {
  file: CvFileRow | null;
  /** Whether the viewer is the owner, who may add, replace and remove it. */
  canChange: boolean;
}

/** PDF and Word, as the server accepts (backend cv-file.ts CV_MIME_TYPES). */
export const CV_ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const none: CvFileView = { file: null, canChange: false };

export const cvFileService = {
  get: async (userId: string): Promise<CvFileView> =>
    isDemoMode() ? none : unwrapApiResponse<CvFileView>((await api.get(`/people/${userId}/cv-file`)).data),

  /** Adds my CV file; the server keeps only the newest. */
  upload: async (file: File): Promise<CvFileView> => {
    const form = new FormData();
    form.append('file', file);
    return unwrapApiResponse<CvFileView>((await api.post('/people/cv-file', form)).data);
  },

  remove: async (id: string): Promise<CvFileView> => unwrapApiResponse<CvFileView>((await api.delete(`/people/cv-file/${id}`)).data),

  /** Saves the file to this computer under the name it was uploaded with. */
  download: async (userId: string, file: CvFileRow) => {
    const response = await api.get<Blob>(`/people/${userId}/cv-file/${file.id}`, { responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
