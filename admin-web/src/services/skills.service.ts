/**
 * API client for skills (PLAN_V2 M4): /skills/catalog, /skills/positions, /skills/gaps, /skills/search (backend
 * operations/skills.controller.ts). The demo workspace has a small catalogue of its own and nobody's skills, so its
 * gaps and search come back empty.
 */
import { del, get, isDemoMode, post, put } from './api';

export type SkillGroup = 'A' | 'B' | 'C' | 'D';

export interface CatalogItem {
  id: string;
  name: string;
  group: SkillGroup;
  description: string;
}

export interface Requirement {
  name: string;
  level: number;
}

export interface PositionNeeds {
  position: string;
  requirements: Requirement[];
  /** Job architecture (M5): family, description, the six grade factors, score, band and approval state. */
  jobFamily?: string | null;
  description?: string;
  gradeFactors?: Record<string, number> | null;
  gradeScore?: number | null;
  gradeBand?: string | null;
  gradeStatus?: 'none' | 'proposed' | 'approved';
  /** What a promotion into it asks besides skills (M7). */
  minQLevel?: number | null;
  minYears?: number | null;
  minRating?: number | null;
  /** Certificates a promotion into it asks for, held and not ended (backend career.ts). */
  requiredCertificates?: string[];
  /** Trainings a promotion into it asks for, finished and verified (backend career.ts). */
  requiredTrainings?: string[];
  /** The headings of the organisation's job description template this description lacks (backend job-description.ts). */
  missingSections?: string[];
  /** The scored positions of the same family, highest first. */
  family?: Array<{ position: string; gradeScore: number | null; gradeBand: string | null }>;
}

/** What an employee level Q1-Q5 stands for, as the organisation wrote it. */
export interface LevelStandard {
  level: number;
  title: string;
  knowledge: string;
  duties: string;
  authority: string;
  responsibility: string;
}

const demoLevels: LevelStandard[] = [1, 2, 3, 4, 5].map((level) => ({
  level, title: `Q${level}`, knowledge: '', duties: '', authority: '', responsibility: '',
}));

export interface Gap {
  name: string;
  required: number;
  current: number;
  gap: number;
}

export interface Gaps {
  people: Array<{ userId: string; position: string; gaps: Gap[] }>;
  needs: Array<{ name: string; people: string[]; totalGap: number }>;
}

const demoCatalog: CatalogItem[] = [
  { id: 'demo-a', name: 'Safety', group: 'A', description: '' },
  { id: 'demo-b', name: 'Welding', group: 'B', description: '' },
  { id: 'demo-c', name: 'Team lead', group: 'C', description: '' },
  { id: 'demo-d', name: 'Planning', group: 'D', description: '' },
];

export const skillsService = {
  catalog: (): Promise<CatalogItem[]> => (isDemoMode() ? Promise.resolve(demoCatalog) : get<CatalogItem[]>('/skills/catalog')),

  addToCatalog: (item: { name: string; group: SkillGroup; description?: string }): Promise<CatalogItem[]> =>
    post<CatalogItem[]>('/skills/catalog', item),

  removeFromCatalog: (id: string): Promise<CatalogItem[]> => del<CatalogItem[]>(`/skills/catalog/${id}`),

  positions: (): Promise<PositionNeeds[]> => (isDemoMode() ? Promise.resolve([]) : get<PositionNeeds[]>('/skills/positions')),

  setPosition: (
    position: string,
    requirements: Requirement[],
    extra: {
      jobFamily?: string | null;
      description?: string;
      minQLevel?: number | null;
      minYears?: number | null;
      minRating?: number | null;
      requiredCertificates?: string[];
      requiredTrainings?: string[];
    } = {},
  ): Promise<PositionNeeds[]> => put<PositionNeeds[]>('/skills/positions', { position, requirements, ...extra }),

  /** Proposes a grade; it waits in the approval matrix (backend jobs.ts, approvals.ts job_grade). */
  proposeGrade: (position: string, factors: Record<string, number>): Promise<PositionNeeds[]> =>
    post<PositionNeeds[]>('/skills/positions/grade', { position, factors }),

  /** The organisation's job description headings; empty when it has set none (the page then offers its default). */
  descriptionTemplate: (): Promise<{ sections: string[] }> =>
    isDemoMode() ? Promise.resolve({ sections: [] }) : get<{ sections: string[] }>('/skills/description-template'),

  setDescriptionTemplate: (sections: string[]): Promise<{ sections: string[] }> =>
    put<{ sections: string[] }>('/skills/description-template', { sections }),

  levels: (): Promise<LevelStandard[]> => (isDemoMode() ? Promise.resolve(demoLevels) : get<LevelStandard[]>('/skills/levels')),

  setLevels: (levels: LevelStandard[]): Promise<LevelStandard[]> => put<LevelStandard[]>('/skills/levels', levels),

  gaps: (): Promise<Gaps> => (isDemoMode() ? Promise.resolve({ people: [], needs: [] }) : get<Gaps>('/skills/gaps')),

  search: (skill: string, minLevel: number): Promise<Array<{ userId: string; level: number }>> =>
    isDemoMode() ? Promise.resolve([]) : get(`/skills/search?skill=${encodeURIComponent(skill)}&minLevel=${minLevel}`),
};
