/**
 * API client for assessment templates and responses.
 */
import { AssessmentResponse, AssessmentTemplate } from '../types/assessment.types';
import { get, isDemoMode, localId, patch, post, shouldUseDemoFallback } from './api';
import { localDay } from '../utils/localDay';

type AssessmentKey = 'templates' | 'responses';

const defaultTemplates: AssessmentTemplate[] = [
  {
    id: 'qt-1',
    title: 'Daily operations checklist',
    description: 'Short daily checklist for supervisors to verify execution, blockers, and handover quality.',
    type: 'inspection',
    status: 'published',
    industry: 'Operations',
    createdAt: '2026-06-12',
    questions: [
      { id: 'q1', text: 'Daily priorities are clear for the team.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Blocked work has an owner and next action.', type: 'yes_no' },
      { id: 'q3', text: 'Handover notes are complete.', type: 'score', maxScore: 5 },
    ],
  },
  {
    id: 'qt-2',
    title: 'Quality feedback form',
    description: 'Captures employee feedback and quality issues that should become improvement work.',
    type: 'quality',
    status: 'draft',
    industry: 'Manufacturing',
    createdAt: '2026-06-11',
    questions: [
      { id: 'q1', text: 'Quality issue description', type: 'text' },
      { id: 'q2', text: 'Issue severity', type: 'score', maxScore: 5 },
    ],
  },
];

const defaultResponses: AssessmentResponse[] = [
  {
    id: 'qr-1',
    templateId: 'qt-1',
    respondent: 'Employee User',
    department: 'Operations',
    status: 'submitted',
    score: 87,
    submittedAt: '2026-06-12 09:10',
    answers: [
      { questionId: 'q1', value: 5 },
      { questionId: 'q2', value: true },
      { questionId: 'q3', value: 4 },
    ],
  },
  {
    id: 'qr-2',
    templateId: 'qt-1',
    respondent: 'Quality Manager',
    department: 'Quality',
    status: 'reviewed',
    score: 76,
    submittedAt: '2026-06-11 16:40',
    answers: [
      { questionId: 'q1', value: 4 },
      { questionId: 'q2', value: false, note: 'Two blockers had no clear owner.' },
      { questionId: 'q3', value: 3 },
    ],
  },
];

const defaults = {
  templates: defaultTemplates,
  responses: defaultResponses,
};

const storageKey = (key: AssessmentKey) => `productivity-demo-assessment-${key}`;

const read = <T>(key: AssessmentKey): T[] => {
  const stored = localStorage.getItem(storageKey(key));
  if (stored) {
    try {
      return JSON.parse(stored) as T[];
    } catch {
      localStorage.removeItem(storageKey(key));
    }
  }
  const initial = defaults[key] as T[];
  localStorage.setItem(storageKey(key), JSON.stringify(initial));
  return initial;
};

const write = <T>(key: AssessmentKey, items: T[]) => {
  localStorage.setItem(storageKey(key), JSON.stringify(items));
  return items;
};

/** The server's data; the demo's (read only when needed) in demo mode or where a dev build has no server. */
const fallback = async <T>(request: () => Promise<T>, demoData: () => T): Promise<T> => {
  if (isDemoMode()) return demoData();
  try {
    return await request();
  } catch (error) {
    if (!shouldUseDemoFallback(error)) {
      // The server's own answer (403, 400, 404…), so the page can say what it
      // said; a new Error here made every refusal read as "offline".
      throw error;
    }
    return demoData();
  }
};

export const assessmentService = {
  getTemplates: () =>
    fallback<AssessmentTemplate[]>(
      () => get('/assessment-templates'),
      () => read<AssessmentTemplate>('templates'),
    ),
  createTemplate: (data: Omit<AssessmentTemplate, 'id' | 'createdAt'>) => {
    if (!isDemoMode()) {
      return post<AssessmentTemplate>('/assessment-templates', data);
    }

    const item: AssessmentTemplate = {
      ...data,
      id: localId('local-template'),
      createdAt: localDay(),
    };
    write('templates', [item, ...read<AssessmentTemplate>('templates')]);
    return Promise.resolve(item);
  },
  updateTemplate: (id: string, data: Partial<AssessmentTemplate>) => {
    if (!isDemoMode()) {
      return patch<AssessmentTemplate>(`/assessment-templates/${id}`, data);
    }

    const updated = read<AssessmentTemplate>('templates').map((template) =>
      template.id === id ? { ...template, ...data } : template,
    );
    write('templates', updated);
    return Promise.resolve(updated.find((template) => template.id === id) as AssessmentTemplate);
  },
  getResponses: () =>
    fallback<AssessmentResponse[]>(
      () => get('/assessment-responses'),
      () => read<AssessmentResponse>('responses'),
    ),
  /** Who answered, when and what it scored are the server's to say; those three are kept only by the demo. */
  createResponse: (data: Omit<AssessmentResponse, 'id'>) => {
    if (!isDemoMode()) {
      const { templateId, department, status, answers } = data;
      return post<AssessmentResponse>('/assessment-responses', { templateId, department, status, answers });
    }

    const item: AssessmentResponse = { ...data, id: localId('local-response') };
    write('responses', [item, ...read<AssessmentResponse>('responses')]);
    return Promise.resolve(item);
  },
  reviewResponse: (id: string, status: AssessmentResponse['status']) => {
    if (!isDemoMode()) {
      return patch<AssessmentResponse>(`/assessment-responses/${id}`, { status });
    }

    const updated = read<AssessmentResponse>('responses').map((response) =>
      response.id === id ? { ...response, status } : response,
    );
    write('responses', updated);
    return Promise.resolve(updated.find((response) => response.id === id) as AssessmentResponse);
  },
};
