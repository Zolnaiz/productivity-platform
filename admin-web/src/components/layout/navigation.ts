import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Bell,
  BarChart3,
  Briefcase,
  GraduationCap,
  LifeBuoy,
  Lightbulb,
  Map as MapIcon,
  Settings,
  Sun,
  Users,
} from 'lucide-react';

/**
 * Where everything is.
 *
 * The menu names sections and a section's pages are tabs across its top, so
 * the side menu stays short. Each section is one subject - my day, the work,
 * 5S, ideas, growth and pay, reports - and holds every page of that subject.
 *
 * There used to be an "Other" section that collected whatever was not
 * everyday work for a person's tier: goals next to pay bands next to the
 * feedback form, thirteen tabs that had nothing to do with each other. Pages
 * now stay in the section their subject belongs to; nothing is hidden behind
 * a catch-all, and a person sees only the pages their role may open.
 */

/** Whose everyday work a page is: `employee` for staff, `manager` for whoever runs others' work. */
export type Tier = 'employee' | 'manager';

export interface NavPage {
  path: string;
  labelKey: string;
  roles?: string[];
  /**
   * What the server asks for, where the role alone does not say: the browser knows an organisation's owner and its
   * administrators both as `admin`, but only the owner may change the workspace or read the log. The same names as
   * on the routes (App.tsx), so the menu offers no page that sends the person back.
   */
  permission?: string;
}

export interface NavSection {
  id: string;
  labelKey: string;
  icon: LucideIcon;
  pages: NavPage[];
  roles?: string[];
  /** Administration: kept at the end of the menu, after everyday work. */
  whole?: boolean;
  /**
   * Reached from the header (the bell, the help button) instead of a row in
   * the side menu. Its pages are still tabs of one section, so a person who
   * opens one sees the rest.
   */
  inHeader?: boolean;
}

const adminRoles = ['admin', 'super_admin'];
// Whoever runs other people's work.
const managerRoles = ['manager', 'admin', 'organization_admin', 'super_admin'];

/** Whether this person runs other people's work, and so reads the organization's figures. */
export const runsOthersWork = (userRoles: readonly string[]) => managerRoles.some((role) => userRoles.includes(role));
// Everybody but a viewer, whom the server refuses these pages: their own hours, goals, week, requests and expenses.
const staffRoles = ['user', ...managerRoles];

export const sections: NavSection[] = [
  {
    // What is mine today: the day's page, my goals, my notes (meeting notes too), my dated things.
    id: 'today',
    labelKey: 'nav.section.today',
    icon: Sun,
    pages: [
      { path: '/dashboard', labelKey: 'nav.today' },
      { path: '/goals', labelKey: 'nav.goals', roles: staffRoles },
      { path: '/calendar', labelKey: 'nav.calendar' },
      { path: '/notes', labelKey: 'nav.notes' },
      { path: '/badges', labelKey: 'nav.badges' },
    ],
  },
  {
    // Running the team: the morning meeting board, progress, going to see.
    id: 'team',
    labelKey: 'nav.section.team',
    icon: Activity,
    roles: managerRoles,
    pages: [
      { path: '/huddle', labelKey: 'nav.huddle' },
      { path: '/progress', labelKey: 'nav.progressBoard' },
      { path: '/gemba', labelKey: 'nav.gemba' },
    ],
  },
  {
    // The work itself: tasks, projects and their plan, the month plan, time written up.
    id: 'work',
    labelKey: 'nav.section.work',
    icon: Briefcase,
    pages: [
      { path: '/tasks', labelKey: 'nav.tasks' },
      { path: '/projects', labelKey: 'nav.projects' },
      { path: '/plan', labelKey: 'nav.monthPlan' },
      { path: '/work-logs', labelKey: 'nav.workLogs', roles: staffRoles },
      { path: '/weekly', labelKey: 'nav.weekly', roles: staffRoles },
    ],
  },
  {
    id: 'quality',
    labelKey: 'nav.section.quality',
    icon: MapIcon,
    pages: [
      { path: '/fives', labelKey: 'nav.fiveS' },
      { path: '/audit-insights', labelKey: 'nav.auditInsights' },
      { path: '/audit-templates', labelKey: 'nav.auditTemplates' },
      { path: '/assessments', labelKey: 'nav.assessments' },
      { path: '/responses', labelKey: 'nav.responses' },
    ],
  },
  {
    id: 'ideas',
    labelKey: 'nav.section.ideas',
    icon: Lightbulb,
    pages: [{ path: '/ideas', labelKey: 'nav.section.ideas' }],
  },
  {
    // A person's growth: skills (M4), KPIs and reviews (M6),
    // the development plan (M8) and pay bands (M9).
    id: 'growth',
    labelKey: 'nav.section.growth',
    icon: GraduationCap,
    pages: [
      { path: '/skills', labelKey: 'nav.skills' },
      { path: '/performance', labelKey: 'nav.performance' },
      { path: '/development', labelKey: 'nav.development' },
      { path: '/pay', labelKey: 'nav.pay' },
    ],
  },
  {
    id: 'notifications',
    labelKey: 'nav.notifications',
    icon: Bell,
    inHeader: true,
    pages: [
      { path: '/notifications', labelKey: 'nav.notifications' },
      // Requests and decisions (M1); the ones waiting for me also show in the action centre.
      { path: '/requests', labelKey: 'nav.requests', roles: staffRoles },
    ],
  },
  {
    id: 'reports',
    labelKey: 'nav.section.reports',
    icon: BarChart3,
    pages: [
      { path: '/reports', labelKey: 'nav.monthlyReport' },
      { path: '/reports/period', labelKey: 'nav.periodReports' },
      { path: '/history', labelKey: 'nav.history' },
      { path: '/analytics', labelKey: 'nav.analytics' },
      // People figures: levels, grades, KPI by department, training needs, retention (M10).
      { path: '/hr-analytics', labelKey: 'nav.hrAnalytics', roles: managerRoles },
      // Monitoring and evaluation: pillars, indicators, targets, forecasts; productivity by department (M&E).
      { path: '/monitoring', labelKey: 'nav.monitoring', roles: managerRoles },
      { path: '/expenses', labelKey: 'nav.expenses', roles: staffRoles },
    ],
  },
  {
    id: 'people',
    labelKey: 'nav.section.people',
    icon: Users,
    // Who works here. Everybody reads the map of the organisation and its cards (M4, M13); a manager also invites
    // their own staff (invitations:create); shaping the departments stays an administrator's.
    whole: true,
    pages: [
      { path: '/users', labelKey: 'nav.users', roles: managerRoles, permission: 'users:read' },
      { path: '/organization', labelKey: 'nav.organization' },
      { path: '/departments', labelKey: 'nav.departments', roles: adminRoles },
    ],
  },
  {
    id: 'settings',
    labelKey: 'nav.settings',
    icon: Settings,
    roles: adminRoles,
    whole: true,
    pages: [
      { path: '/setup', labelKey: 'nav.setup' },
      { path: '/settings', labelKey: 'nav.settings', permission: 'organization:update' },
      { path: '/organizations', labelKey: 'nav.organizations', permission: 'organization:update' },
      { path: '/admin', labelKey: 'nav.adminHome' },
      { path: '/audit', labelKey: 'nav.auditLog', permission: 'auditlog:read' },
    ],
  },
  {
    // Help, the feedback form and the usability survey: last, for everyone.
    id: 'support',
    labelKey: 'nav.section.support',
    icon: LifeBuoy,
    whole: true,
    inHeader: true,
    pages: [
      { path: '/help', labelKey: 'nav.help' },
      { path: '/feedback', labelKey: 'nav.feedback' },
      { path: '/usability', labelKey: 'nav.usability' },
    ],
  },
];

const allowed = (roles: string[] | undefined, userRoles: readonly string[]) =>
  !roles?.length || roles.some((role) => userRoles.includes(role));

/** The tier whose everyday pages this person keeps in sight. */
export const tierOf = (userRoles: readonly string[]): Tier => (runsOthersWork(userRoles) ? 'manager' : 'employee');

/** Until the permission list has come, a page is offered by role alone, as ProtectedRoute lets it open. */
const permitted = (permission: string | undefined, permissions: readonly string[]) =>
  !permission || !permissions.length || permissions.includes('*') || permissions.includes(permission);

/** The sections this person has, each holding only the pages they may open; empty ones are left out. */
export const visibleSections = (userRoles: readonly string[], permissions: readonly string[] = []): NavSection[] =>
  sections
    .filter((section) => allowed(section.roles, userRoles))
    .map((section) => ({
      ...section,
      pages: section.pages.filter((page) => allowed(page.roles, userRoles) && permitted(page.permission, permissions)),
    }))
    .filter((section) => section.pages.length > 0);

/** The rows of the side menu: every visible section but those the header reaches. */
export const sidebarSections = (userRoles: readonly string[], permissions: readonly string[] = []): NavSection[] =>
  visibleSections(userRoles, permissions).filter((section) => !section.inHeader);

/** How many pages a person sees outside administration and help. */
export const everydayPageCount = (userRoles: readonly string[]) =>
  visibleSections(userRoles)
    .filter((section) => !section.whole)
    .reduce((count, section) => count + section.pages.length, 0);

const matches = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/**
 * The page of `candidates` that `pathname` is on: the longest match, so the
 * half-year report is its own tab and not the monthly one beneath it.
 */
export const currentPage = (pathname: string, candidates: readonly NavSection[]) => {
  let best: { section: NavSection; page: NavPage } | undefined;
  for (const section of candidates) {
    for (const page of section.pages) {
      if (matches(pathname, page.path) && (!best || page.path.length > best.page.path.length)) {
        best = { section, page };
      }
    }
  }
  return best;
};
