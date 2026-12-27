/** API client for POST /organization-export (backend operations/organization-export.controller.ts). The owner only. */
import { api } from './api';

export const organizationExportService = {
  /**
   * Fetches the whole archive and saves it to this computer. Without the usual 30-second limit: an organization's
   * photographs take as long as the line is slow.
   */
  download: async () => {
    const response = await api.post<Blob>('/organization-export', {}, { responseType: 'blob', timeout: 0 });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `organization-export-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
