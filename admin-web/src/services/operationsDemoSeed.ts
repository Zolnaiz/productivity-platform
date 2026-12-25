/**
 * Sample records the demo workspace starts from.
 *
 * Read only by `operationsDemoStore`, which copies them into localStorage the
 * first time a collection is opened and merges new ones in after that.
 */
import { AuditRun, AuditTemplate, Project, TimeEntry, WorkLog, WorkTask } from '../types/operations.types';
import { DailyGoal } from '../types/productivity.types';
import { demoAuditHistory } from './demoAuditHistory';

/** The collections the demo store keeps, one localStorage entry each. */
export type DemoKey = 'projects' | 'tasks' | 'workLogs' | 'timeEntries' | 'auditTemplates' | 'auditRuns' | 'goals';

export const demoProjects: Project[] = [
  {
    id: 'p1',
    organizationId: 'demo-org',
    ownerId: 'u1',
    name: 'Operations productivity rollout',
    description: 'Task, time, work log, and monthly reporting MVP.',
    status: 'active',
    priority: 'high',
    progress: 62,
    dueDate: '2026-07-15',
    budget: 25000000,
  },
  {
    id: 'p2',
    organizationId: 'demo-org',
    ownerId: 'u1',
    name: '5S audit implementation',
    description: 'Manufacturing checklist templates and audit scoring.',
    status: 'planned',
    priority: 'medium',
    progress: 25,
    dueDate: '2026-08-01',
  },
];

export const demoTasks: WorkTask[] = [
  {
    id: 't1',
    organizationId: 'demo-org',
    title: 'Build project and task APIs',
    projectId: 'p1',
    assigneeId: 'u1',
    reporterId: 'u1',
    status: 'done',
    priority: 'high',
    dueDate: '2026-06-14',
    estimatedHours: 8,
    actualHours: 7,
  },
  {
    id: 't2',
    organizationId: 'demo-org',
    title: 'Connect work log dashboard',
    projectId: 'p1',
    assigneeId: 'u3',
    reporterId: 'u1',
    status: 'in_progress',
    priority: 'high',
    dueDate: '2026-06-18',
    estimatedHours: 6,
    actualHours: 3,
  },
  {
    id: 't3',
    organizationId: 'demo-org',
    title: 'Prepare 5S template library',
    projectId: 'p2',
    assigneeId: 'u2',
    reporterId: 'u1',
    status: 'todo',
    priority: 'medium',
    dueDate: '2026-06-25',
    estimatedHours: 5,
    actualHours: 0,
  },
];

export const demoWorkLogs: WorkLog[] = [
  {
    id: 'w1',
    organizationId: 'demo-org',
    userId: 'u1',
    logDate: '2026-06-12',
    projectId: 'p1',
    taskId: 't1',
    summary: 'Backend operations module and frontend shell were connected.',
    nextSteps: 'Add real report generation and monthly summary exports.',
    hours: 6.5,
  },
  {
    id: 'w2',
    organizationId: 'demo-org',
    userId: 'u3',
    logDate: '2026-06-11',
    projectId: 'p1',
    summary: 'Product blueprint and route structure were finalized.',
    blockers: 'Old scaffold pages had incomplete TypeScript types.',
    hours: 4,
  },
];

export const demoTimeEntries: TimeEntry[] = [
  {
    id: 'te1',
    organizationId: 'demo-org',
    userId: 'u1',
    workDate: '2026-06-12',
    projectId: 'p1',
    taskId: 't1',
    hours: 6.5,
    note: 'API and shell work',
  },
  {
    id: 'te2',
    organizationId: 'demo-org',
    userId: 'u3',
    workDate: '2026-06-11',
    projectId: 'p1',
    hours: 4,
    note: 'Planning and cleanup',
  },
];

export const demoDailyGoals: DailyGoal[] = [
  { id: 'g1', organizationId: 'demo-org', userId: 'u1', title: 'Finish operations MVP shell', date: '2026-06-23', completed: true },
  { id: 'g2', organizationId: 'demo-org', userId: 'u1', title: 'Add daily productivity tools', date: '2026-06-23', completed: false },
  { id: 'g3', organizationId: 'demo-org', userId: 'u1', title: 'Review carry-over work', date: '2026-06-20', completed: false },
];

export const demoAuditTemplates: AuditTemplate[] = [
  {
    id: 'a1',
    organizationId: 'demo-org',
    title: '5S Workplace Audit',
    description: 'Sort, Set in order, Shine, Standardize, Sustain audit template.',
    category: '5s',
    industry: 'Manufacturing',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Unnecessary items are removed from the workplace.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Tools and materials are clearly labeled.', type: 'score', maxScore: 5 },
      { id: 'q3', text: 'Cleaning responsibilities are visible.', type: 'score', maxScore: 5 },
    ],
  },
  {
    id: 'a2',
    organizationId: 'demo-org',
    title: 'Fire Safety Inspection',
    description: 'Emergency exits, extinguisher access, and safety signage.',
    category: 'safety',
    industry: 'Facility management',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Emergency exits are clear.', type: 'yes_no' },
      { id: 'q2', text: 'Fire extinguishers are inspected.', type: 'yes_no' },
    ],
  },
  {
    id: 'a3',
    title: 'Construction Site Safety',
    description: 'PPE, edge protection, housekeeping, permits, and hazard control checklist.',
    category: 'safety',
    industry: 'Construction',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Workers are using required PPE.', type: 'yes_no' },
      { id: 'q2', text: 'Open edges and elevated work areas are protected.', type: 'score', maxScore: 5 },
      { id: 'q3', text: 'Tools, cables, and materials do not create trip hazards.', type: 'score', maxScore: 5 },
      { id: 'q4', text: 'High-risk work permits are visible where required.', type: 'yes_no' },
    ],
  },
  {
    id: 'a4',
    title: 'Restaurant Food Safety',
    description: 'Temperature control, hygiene, cleaning schedule, and storage compliance.',
    category: 'compliance',
    industry: 'Hospitality',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Cold and hot holding temperatures are within required limits.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Handwashing and sanitation supplies are available.', type: 'yes_no' },
      { id: 'q3', text: 'Food is labeled and stored by expiry date.', type: 'score', maxScore: 5 },
      { id: 'q4', text: 'Cleaning schedule is completed for the current shift.', type: 'yes_no' },
    ],
  },
  {
    id: 'a5',
    title: 'Vehicle Inspection',
    description: 'Pre-trip vehicle checklist for logistics and transport operations.',
    category: 'safety',
    industry: 'Logistics',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Brakes, lights, horn, and mirrors are working.', type: 'yes_no' },
      { id: 'q2', text: 'Tires and fluid levels are acceptable.', type: 'score', maxScore: 5 },
      { id: 'q3', text: 'Vehicle documents and emergency kit are present.', type: 'yes_no' },
    ],
  },
  {
    id: 'a6',
    title: 'Forklift Inspection',
    description: 'Daily forklift inspection for warehouse and logistics teams.',
    category: 'safety',
    industry: 'Logistics',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Forks, mast, chains, and hydraulics show no visible damage.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Warning lights, alarm, horn, and seatbelt work.', type: 'yes_no' },
      { id: 'q3', text: 'Battery or fuel condition is safe for operation.', type: 'score', maxScore: 5 },
    ],
  },
  {
    id: 'a7',
    title: 'Retail Store Opening Checklist',
    description: 'Store readiness, safety, merchandising, and customer experience checklist.',
    category: 'quality',
    industry: 'Retail',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Entrance, aisles, and checkout areas are clean and clear.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Promotions and price labels are accurate.', type: 'yes_no' },
      { id: 'q3', text: 'Critical stock gaps are logged for replenishment.', type: 'score', maxScore: 5 },
    ],
  },
  {
    id: 'a8',
    title: 'Facility Energy Audit',
    description: 'Energy saving opportunities for lighting, HVAC, equipment, and behavior.',
    category: 'operational_excellence',
    industry: 'Facility management',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Lights and equipment are turned off in unused areas.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'HVAC temperature settings are within standard range.', type: 'score', maxScore: 5 },
      { id: 'q3', text: 'Energy leaks or abnormal consumption points are documented.', type: 'text' },
    ],
  },
  {
    id: 'a9',
    title: 'QMS Process Audit',
    description: 'Quality management process audit for documentation and corrective actions.',
    category: 'quality',
    industry: 'Manufacturing',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Current SOPs are available at the point of work.', type: 'yes_no' },
      { id: 'q2', text: 'Nonconformities have owner, due date, and action status.', type: 'score', maxScore: 5 },
      { id: 'q3', text: 'Records are complete and traceable.', type: 'score', maxScore: 5 },
    ],
  },
  {
    id: 'a10',
    title: 'Kaizen Improvement Walk',
    description: 'Operational excellence checklist for waste, flow, standard work, and improvement ideas.',
    category: 'operational_excellence',
    industry: 'Manufacturing',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Visible waste or waiting time is identified.', type: 'text' },
      { id: 'q2', text: 'Standard work is followed and visible.', type: 'score', maxScore: 5 },
      { id: 'q3', text: 'Improvement idea has owner and next experiment.', type: 'yes_no' },
    ],
  },
  {
    id: 'a11',
    title: 'Risk and Compliance Review',
    description: 'General compliance review for operational risks, controls, and evidence.',
    category: 'risk',
    industry: 'General',
    isActive: true,
    questions: [
      { id: 'q1', text: 'Top operational risks have assigned controls.', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Evidence for required checks is available.', type: 'yes_no' },
      { id: 'q3', text: 'Open compliance gaps are tracked as tasks.', type: 'yes_no' },
    ],
  },
];

export const demoAuditRuns: AuditRun[] = [
  {
    id: 'ar1',
    templateId: 'a1',
    // The quality manager walks the floor; without an auditor the run belongs
    // to nobody and nobody's month shows the audit they carried out.
    auditorId: 'u2',
    location: 'Main production floor',
    status: 'submitted',
    score: 82,
    createdAt: '2026-06-12T09:00:00.000Z',
    answers: [
      { questionId: 'q1', value: 4 },
      { questionId: 'q2', value: 4 },
      { questionId: 'q3', value: 4 },
    ],
  },
  ...demoAuditHistory,
];

export const demoSeed: Record<DemoKey, unknown[]> = {
  projects: demoProjects,
  tasks: demoTasks,
  workLogs: demoWorkLogs,
  timeEntries: demoTimeEntries,
  goals: demoDailyGoals,
  auditTemplates: demoAuditTemplates,
  auditRuns: demoAuditRuns,
};
