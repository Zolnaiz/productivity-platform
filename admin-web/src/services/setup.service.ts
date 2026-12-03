/**
 * API client for set-up by organisation type (PLAN_V2 M11): /org/setup/types, /preview, /apply (backend
 * operations/org-setup.controller.ts). The demo workspace is already set up, so it offers no template.
 */
import { get, isDemoMode, post } from './api';

export type OrgType = 'office' | 'restaurant' | 'factory' | 'retail';

export interface SetupPreview {
  type: OrgType;
  branches: string[];
  departments: string[];
  skills: Array<{ name: string; group: string }>;
  positions: Array<{ position: string; jobFamily: string }>;
}

export interface SetupRequest {
  type: OrgType;
  branches: number;
  departments?: number[];
  language: 'mn' | 'en';
}

export const setupService = {
  types: (): Promise<Array<{ type: OrgType; departments: Array<{ mn: string; en: string }> }>> =>
    isDemoMode() ? Promise.resolve([]) : get('/org/setup/types'),
  preview: (body: SetupRequest): Promise<SetupPreview> => post('/org/setup/preview', body),
  apply: (body: SetupRequest): Promise<{ type: OrgType; added: Record<'branches' | 'departments' | 'skills' | 'positions', number> }> =>
    post('/org/setup/apply', body),
};
