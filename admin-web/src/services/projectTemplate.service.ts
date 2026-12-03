/**
 * API client for project templates (PLAN_V2 M2; backend operations/project-templates.controller.ts): the list,
 * saving a project's plan as one, starting a new project from one, and removing one.
 *
 * The demo workspace has no templates: they live on the server only, so the pages hide them there
 * (`templatesAvailable`).
 */
import { api, isDemoMode, unwrapApiResponse } from './api';

export interface ProjectTemplateSummary {
  id: string;
  name: string;
  /** How many steps the plan holds. */
  steps: number;
  /** Its phases' names, in order. */
  phases: string[];
  createdBy?: string;
  createdAt?: string;
}

export interface AppliedTemplate {
  projectId: string;
  name: string;
  phases: number;
  steps: number;
  startDate: string;
  dueDate: string | null;
}

const send = async <T>(request: Promise<{ data: T | { data: T } }>): Promise<T> => unwrapApiResponse((await request).data);

export const projectTemplateService = {
  templatesAvailable: (): boolean => !isDemoMode(),

  list: (): Promise<ProjectTemplateSummary[]> => send(api.get('/project-templates')),

  saveFrom: (projectId: string, name: string): Promise<ProjectTemplateSummary> =>
    send(api.post(`/projects/${projectId}/template`, { name })),

  apply: (templateId: string, project: { name: string; startDate?: string }): Promise<AppliedTemplate> =>
    send(api.post(`/project-templates/${templateId}/apply`, { name: project.name, startDate: project.startDate || undefined })),

  remove: (templateId: string): Promise<{ removed: boolean }> => send(api.delete(`/project-templates/${templateId}`)),
};
