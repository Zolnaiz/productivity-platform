/**
 * No organization reaches another's data, on any route.
 *
 * Every service filters by organization by hand, so one forgotten filter would show one customer's records to another
 * and nothing else would fail. This does not list the routes to check: it reads them from the running application, so
 * a route added tomorrow is checked tomorrow.
 *
 *   1. Organization A gets a row in every table that has an `organization_id`, each text in it carrying MARK.
 *   2. The owner of organization B - the highest role a customer has - calls every route with A's ids.
 *   3. No answer may carry MARK, and no row of A's may have changed.
 *
 * A route that refuses B only because the body was malformed proves nothing, so those are listed by the last test and
 * have to be given a valid body in BODIES.
 */
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as request from 'supertest';
import { bootApp, buildTeam, data, layoutBody, Team } from './app';

/** New on every run, so the suite can run again on the same database. Short: some columns hold few characters. */
const MARK = `ZZ${Date.now().toString(36).toUpperCase()}`;
const PERIOD = '2026-01';

type Column = { name: string; type: string; required: boolean; hasDefault: boolean; length: number | null };
type Route = { method: string; path: string; params: string[] };

let app: INestApplication;
let db: DataSource;
let a: Team;
let b: Team;
let organizationA: string;
/** `table.column` -> the first value its check constraint allows, for columns that take only certain words. */
const allowed: Record<string, string> = {};
/** Table name -> the id of A's row in it. */
const rows: Record<string, string> = {};
let routes: Route[];

const readAllowedValues = async () => {
  const checks: { table: string; rule: string }[] = await db.query(`
    SELECT conrelid::regclass::text AS "table", pg_get_constraintdef(oid) AS rule
    FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace`);
  for (const { table, rule } of checks) {
    const match = /\((\w+)\)::text = ANY \(\(ARRAY\['([^']+)'/.exec(rule);
    if (match) allowed[`${table}.${match[1]}`] = match[2];
  }
};

const tableColumns = async () => {
  const found: any[] = await db.query(`
    SELECT table_name, column_name, udt_name, is_nullable, column_default, character_maximum_length
    FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`);
  const tables = new Map<string, Column[]>();
  for (const row of found) {
    const columns = tables.get(row.table_name) ?? [];
    columns.push({
      name: row.column_name,
      type: row.udt_name,
      required: row.is_nullable === 'NO' && row.column_default === null,
      hasDefault: row.column_default !== null,
      length: row.character_maximum_length,
    });
    tables.set(row.table_name, columns);
  }
  return tables;
};

/** Which table a reference column points at. The schema keeps most references as plain columns, so the name says it. */
const referenced = (table: string, column: string): string | undefined =>
  ({
    project_id: 'projects',
    task_id: 'work_tasks',
    template_id: table === 'audit_runs' ? 'audit_templates' : 'assessment_templates',
    department_id: 'departments',
    branch_id: 'org_branches',
    team_id: 'org_teams',
    phase_id: 'project_phases',
    pillar_id: 'me_pillars',
    indicator_id: 'me_indicators',
    round_id: 'sus_rounds',
    layout_id: 'five_s_layouts',
    work_log_id: 'work_logs',
  })[column];

/** Referenced tables first; the rest in any order. */
const FIRST = [
  'org_branches', 'departments', 'org_teams', 'projects', 'project_phases', 'work_tasks', 'work_logs', 'audit_templates',
  'assessment_templates', 'me_pillars', 'me_indicators', 'sus_rounds', 'five_s_layouts',
];

const PEOPLE = /^(user|owner|author|manager|assignee|reporter|requester|approver|auditor|respondent|walker|about_user|from_user)_id$|_by$/;

/** What a column cannot take the marker for. */
const FIXED: Record<string, unknown> = {
  'attachments.owner_type': 'task',
  'five_s_layouts.zones': JSON.stringify([{ id: `zone-${MARK}`, code: MARK, name: MARK, redTags: [] }]),
  'invitations.expires_at': '2099-01-01',
};

const valueFor = (table: string, column: Column): unknown => {
  const fixed = FIXED[`${table}.${column.name}`];
  if (fixed !== undefined) return fixed;
  if (allowed[`${table}.${column.name}`]) return allowed[`${table}.${column.name}`];
  if (column.name === 'organization_id') return organizationA;
  if (table === 'attachments' && column.name === 'owner_id') return rows.work_tasks;
  if (PEOPLE.test(column.name)) return a.employeeId;
  const target = referenced(table, column.name);
  if (target) return rows[target] ?? null;
  if (column.hasDefault || column.name === 'deletedAt') return undefined;
  if (/(^|_)period$/.test(column.name)) return PERIOD;
  if (column.type === 'varchar' || column.type === 'text') {
    return column.name.endsWith('_id') ? undefined : `${MARK} ${column.name}`.slice(0, column.length ?? 60);
  }
  if (!column.required) return undefined;
  if (column.type === 'date' || column.type === 'timestamptz') return '2026-01-15';
  if (column.type === 'jsonb') return '{}';
  if (column.type.startsWith('_')) return '{3,3,3,3,3,3,3,3,3,3}';
  return 1;
};

const fillOrganizationA = async () => {
  await readAllowedValues();
  const tables = await tableColumns();
  const owned = [...tables].filter(([table, columns]) => table !== 'users' && columns.some((column) => column.name === 'organization_id'));
  owned.sort(([x], [y]) => (FIRST.indexOf(x) + 1 || 99) - (FIRST.indexOf(y) + 1 || 99));
  for (const [table, columns] of owned) {
    const values = columns.map((column) => [column.name, valueFor(table, column)] as const).filter(([, value]) => value !== undefined);
    const [row] = await db.query(
      `INSERT INTO "${table}" (${values.map(([name]) => `"${name}"`).join(', ')}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      values.map(([, value]) => value),
    );
    rows[table] = row.id;
  }
  // Something in the trash, which has routes of its own.
  for (const [table, title] of [['projects', 'name'], ['work_tasks', 'title']]) {
    const [row] = await db.query(
      `INSERT INTO "${table}" ("${title}", organization_id, "deletedAt") VALUES ($1, $2, now()) RETURNING id`,
      [`${MARK} removed`, organizationA],
    );
    rows[`${table} (trash)`] = row.id;
  }
  await db.query(`UPDATE users SET position = $1, phone = $1 WHERE organization_id = $2`, [MARK, organizationA]);
  await db.query(`UPDATE organizations SET address = $1 WHERE id = $2`, [MARK, organizationA]);
};

/** Every row A owns, table by table, as text. */
const snapshotOfA = async () => {
  const state: Record<string, string> = {};
  for (const [table, columns] of await tableColumns()) {
    const key = table === 'organizations' ? 'id' : columns.some((column) => column.name === 'organization_id') ? 'organization_id' : null;
    if (!key) continue;
    const found = await db.query(`SELECT row_to_json(t)::text AS row FROM "${table}" t WHERE t."${key}"::text = $1 ORDER BY t.id::text`, [organizationA]);
    state[table] = found.map((entry: { row: string }) => entry.row).join('\n');
  }
  return state;
};

const readRoutes = (): Route[] => {
  const stack: any[] = app.getHttpAdapter().getInstance().router.stack;
  return stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => ({
        method,
        path: String(layer.route.path),
        params: [...String(layer.route.path).matchAll(/:(\w+)/g)].map((match) => match[1]),
      })),
    );
};

/** The value of a named parameter; `id` alone says nothing about its table, so it is tried with every row. */
const parameter = (name: string): string | undefined =>
  ({
    userId: a.employeeId,
    period: PERIOD,
    taskId: rows.work_tasks,
    projectId: rows.projects,
    phaseId: rows.project_phases,
    itemId: rows.task_checklist_items,
    commentId: rows.task_comments,
    attachmentId: rows.attachments,
    versionId: rows.five_s_layout_versions,
    planId: rows.five_s_layouts,
    zoneId: `zone-${MARK}`,
    indicatorId: rows.me_indicators,
    departmentId: rows.departments,
    entryId: rows.credit_entries,
    token: 'not-a-token',
  })[name];

/** A body each route accepts, so what refuses B is the organization and not the validation. */
const BODIES: Record<string, object> = {
  'POST /users/:id/change-role': { role: 'viewer' },
  'PATCH /five-s-layouts/:id': { ...layoutBody({ name: 'Taken over', site: 'S', scale: '1:100' }, []) },
  'POST /five-s-layouts/:planId/zones/:zoneId/red-tags': { title: 'Not theirs to tag' },
  'PATCH /ideas/:id/review': { status: 'declined' },
  'PUT /sus/rounds/:id/answers/mine': { answers: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3] },
  'POST /projects/:id/template': { name: 'Copied plan' },
  'POST /development/credits/grant/:userId': { amount: 1, note: 'Not their employee' },
  'POST /monitoring/indicators/:id/simulate': { monthlyGrowth: 5 },
};

/**
 * Routes a wrong organization cannot be told apart on: their `id` is not a row's. The invitation token is its own
 * proof; the month routes read the caller's own organization's month, whatever month is named.
 */
const NAMES_NO_ROW = [
  'POST /auth/invitations/token/:token/accept',
  'POST /operations/monthly-closes/:id/reopen',
  'GET /operations/monthly-closes/:id/history',
];

const call = (route: Route, path: string, body?: object) => {
  const made = (request(app.getHttpServer()) as any)[route.method](path).set('Authorization', `Bearer ${b.owner.token}`);
  return (route.method === 'get' ? made : made.send(body ?? {})) as Promise<request.Response>;
};

beforeAll(async () => {
  app = await bootApp();
  db = app.get(DataSource);
  a = await buildTeam(app);
  b = await buildTeam(app);
  [{ organization_id: organizationA }] = await db.query('SELECT organization_id FROM users WHERE id = $1', [a.ownerId]);
  await fillOrganizationA();
  routes = readRoutes();
});

afterAll(async () => {
  await app?.close();
});

describe('Tenant isolation', () => {
  it('lets the owner of another organization read and change nothing, on every route there is', async () => {
    const before = await snapshotOfA();
    const ids = [...new Set([...Object.values(rows), a.ownerId, a.managerId, a.employeeId, organizationA])];
    const leaks: string[] = [];
    const failures: string[] = [];
    const unproven: string[] = [];

    for (const route of routes) {
      const key = `${route.method.toUpperCase()} ${route.path.replace('/api', '')}`;
      // These end B's own session or make new accounts; they name nobody else's records.
      if (/\/auth\/(logout|register|login|refresh|forgot|reset|change)/.test(route.path)) continue;
      const statuses = new Set<number>();
      for (const id of route.params.includes('id') ? ids : ['']) {
        const path = route.path.replace(/:(\w+)/g, (_, name) => (name === 'id' ? id : parameter(name) ?? `missing-${name}`));
        const response = await call(route, path, BODIES[key]);
        statuses.add(response.status);
        const text = JSON.stringify(response.body ?? '') + (response.text ?? '');
        if (text.includes(MARK) && !path.includes(MARK)) leaks.push(`${key} -> ${response.status} ${text.slice(0, 200)}`);
        if (response.status >= 500) failures.push(`${key} (${path}) -> ${response.status}`);
      }
      if (route.params.length && ![...statuses].some((status) => status !== 400) && !NAMES_NO_ROW.includes(key)) unproven.push(key);
      if (process.env.UC_LOG) console.log(key, [...statuses].join(','));
    }

    const after = await snapshotOfA();
    const changed = Object.keys(before).filter((table) => before[table] !== after[table]);
    expect({ leaks, changed, failures, unproven }).toEqual({ leaks: [], changed: [], failures: [], unproven: [] });
  }, 600_000);

  it('gives nothing away when a list is asked for with another organization\'s ids', async () => {
    const queries = {
      userId: a.employeeId, projectId: rows.projects, taskId: rows.work_tasks, assigneeIds: a.employeeId,
      zoneId: `zone-${MARK}`, departmentId: rows.departments, id: rows.five_s_layouts, ownerType: 'task', ownerId: rows.work_tasks,
    };
    const { ownerType, ownerId, ...single } = queries;
    const asked = [
      ...Object.entries(single).map(([name, value]) => `${name}=${value}`),
      `ownerType=${ownerType}&ownerId=${ownerId}`,
    ];
    const leaks: string[] = [];
    for (const route of routes.filter((candidate) => candidate.method === 'get' && !candidate.params.length)) {
      for (const query of asked) {
        const path = `${route.path}?${query}&period=${PERIOD}&month=${PERIOD}&week=2026-01-12`;
        const response = await call(route, path);
        if (response.status >= 500 || JSON.stringify(response.body ?? '').replaceAll(`zone-${MARK}`, '').includes(MARK)) {
          leaks.push(`${path} -> ${response.status}`);
        }
      }
    }
    expect(leaks).toEqual([]);
  }, 300_000);

  it('stores no reference to another organization\'s records', async () => {
    const day = '2026-01-15';
    const attempts: [string, object][] = [
      ['/projects', { name: 'P', ownerId: a.employeeId }],
      ['/tasks', { title: 'T', assigneeId: a.employeeId }],
      ['/tasks', { title: 'T', projectId: rows.projects }],
      ['/tasks', { title: 'T', reporterId: a.employeeId }],
      ['/work-logs', { summary: 'W', logDate: day, projectId: rows.projects }],
      ['/work-logs', { summary: 'W', logDate: day, taskId: rows.work_tasks }],
      ['/work-logs/daily', { summary: 'W', logDate: day, hours: 1, taskId: rows.work_tasks }],
      ['/time-entries', { workDate: day, hours: 1, projectId: rows.projects }],
      ['/time-entries', { workDate: day, hours: 1, taskId: rows.work_tasks }],
      ['/expenses', { title: 'E', amount: 1, expenseDate: day, projectId: rows.projects }],
      ['/departments', { name: 'D', managerId: a.employeeId }],
      ['/audit-runs', { templateId: rows.audit_templates, status: 'submitted', answers: [] }],
      ['/assessment-responses', { templateId: rows.assessment_templates, answers: [] }],
      ['/gemba', { area: 'G', observations: 'O', followUps: [{ title: 'F', assigneeId: a.employeeId }] }],
      ['/blockers', { kind: 'material', place: 'B', departmentId: rows.departments }],
      ['/org/teams', { departmentId: rows.departments, name: 'X' }],
      ['/directives', { title: 'Directive', description: 'D', assigneeId: a.employeeId, dueDate: day }],
      ['/monitoring/indicators', { name: 'I', pillarId: rows.me_pillars, departmentId: rows.departments }],
    ];
    for (const [path, body] of attempts) {
      const response = await b.owner.post(path, body);
      if (process.env.UC_LOG) console.log('REF', path, JSON.stringify(body).slice(0, 90), response.status);
      expect(response.status).toBeLessThan(500);
    }
    // The same references, slipped into a record that already exists.
    const own = async (path: string, body: object) => data(await b.owner.post(path, body)).id;
    const edits: [string, object][] = [
      [`/projects/${await own('/projects', { name: 'Own' })}`, { ownerId: a.employeeId }],
      [`/tasks/${await own('/tasks', { title: 'Own' })}`, { assigneeId: a.employeeId }],
      [`/tasks/${await own('/tasks', { title: 'Own 2' })}`, { reporterId: a.employeeId }],
      [`/tasks/${await own('/tasks', { title: 'Own 3' })}`, { projectId: rows.projects }],
      [`/expenses/${await own('/expenses', { title: 'Own', amount: 1, expenseDate: day })}`, { projectId: rows.projects }],
      [`/departments/${await own('/departments', { name: 'Own' })}`, { managerId: a.employeeId }],
      [`/org/departments/${await own('/departments', { name: 'Own 2' })}`, { branchId: rows.org_branches }],
      [`/org/people/${b.employeeId}`, { departmentId: rows.departments }],
      [`/org/people/${b.employeeId}`, { teamId: rows.org_teams }],
    ];
    for (const [path, body] of edits) {
      const response = await b.owner.patch(path, body);

      expect([400, 404]).toContain(response.status);
    }

    const [{ organization_id: organizationB }] = await db.query('SELECT organization_id FROM users WHERE id = $1', [b.ownerId]);
    const theirs = [...Object.values(rows), a.ownerId, a.managerId, a.employeeId, organizationA];
    const stored: string[] = [];
    for (const [table, columns] of await tableColumns()) {
      // The trail records what was asked for, refused values included; it is not a reference anything follows.
      if (table === 'audit_log_entries' || !columns.some((column) => column.name === 'organization_id')) continue;
      const found = await db.query(`SELECT row_to_json(t)::text AS row FROM "${table}" t WHERE organization_id::text = $1`, [organizationB]);
      for (const { row } of found) if (theirs.some((id) => row.includes(id))) stored.push(`${table}: ${row.slice(0, 300)}`);
    }
    expect(stored).toEqual([]);
  }, 60_000);
});
