/**
 * npm run seed - fills a database with a demo organisation: people, projects, tasks, 5S zones, audits and
 * guidelines. For development and the demo only.
 */
import dataSource from '../src/migrations/data-source';
import * as bcrypt from 'bcrypt';
import { defaultGuidelineContent } from '../src/operations/five-s-guideline-content';

const organizationId = process.env.SEED_ORGANIZATION_ID || '11111111-1111-4111-8111-000000000001';
const ownerId = process.env.SEED_OWNER_ID || '22222222-2222-4222-8222-000000000001';
const ownerEmail = process.env.SEED_OWNER_EMAIL || 'owner@example.com';
const ownerPassword = process.env.SEED_OWNER_PASSWORD || 'Password123';
// Somebody on the floor, to see the application as an operator does: their
// own tasks and write-ups, the 5S walk, and none of a manager's screens.
const operatorId = process.env.SEED_OPERATOR_ID || '22222222-2222-4222-8222-000000000002';
const operatorEmail = process.env.SEED_OPERATOR_EMAIL || 'operator@example.com';
const operatorPassword = process.env.SEED_OPERATOR_PASSWORD || ownerPassword;

const projectOne = '11111111-1111-4111-8111-111111111111';
const projectTwo = '22222222-2222-4222-8222-222222222222';
const taskOne = '33333333-3333-4333-8333-333333333333';
const taskTwo = '44444444-4444-4444-8444-444444444444';
const taskThree = '55555555-5555-4555-8555-555555555555';
const workLogOne = '66666666-6666-4666-8666-666666666666';
const timeEntryOne = '77777777-7777-4777-8777-777777777777';
const auditTemplateOne = '88888888-8888-4888-8888-888888888888';
const auditRunOne = '99999999-9999-4999-8999-999999999999';
const assessmentTemplateOne = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const assessmentResponseOne = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const expenseOne = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const dailyGoalOne = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const dailyGoalTwo = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const fiveSLayoutOne = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

const json = (value: unknown) => JSON.stringify(value);

async function seed() {
  await dataSource.initialize();
  const ownerPasswordHash = await bcrypt.hash(ownerPassword, 10);

  await dataSource.query(
    `
      INSERT INTO organizations (
        id, name, description, contact_email, phone, features, settings, is_active
      ) VALUES (
        $1,
        'Demo Operations Workspace',
        'Productivity, 5S, audit, and monthly reporting demo organization.',
        $2,
        '99000000',
        'tasks,projects,time,5s,audits,reports',
        $3,
        true
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        contact_email = EXCLUDED.contact_email,
        features = EXCLUDED.features,
        settings = EXCLUDED.settings,
        updated_at = now()
    `,
    [
      organizationId,
      ownerEmail,
      json({
        language: 'mn',
        timezone: 'Asia/Ulaanbaatar',
        currency: 'MNT',
        theme: 'light',
      }),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO users (
        id, "firstName", "lastName", email, password, role, position, phone, is_active, organization_id, email_verified
      ) VALUES (
        $1,
        'Demo',
        'Owner',
        $2,
        $3,
        'organization_admin',
        'Workspace Owner',
        '99000000',
        true,
        $4,
        true
      )
      ON CONFLICT (email) DO UPDATE SET
        "firstName" = EXCLUDED."firstName",
        "lastName" = EXCLUDED."lastName",
        password = EXCLUDED.password,
        role = EXCLUDED.role,
        position = EXCLUDED.position,
        phone = EXCLUDED.phone,
        is_active = true,
        organization_id = EXCLUDED.organization_id,
        email_verified = true,
        updated_at = now()
    `,
    [ownerId, ownerEmail, ownerPasswordHash, organizationId],
  );

  await dataSource.query(
    `
      INSERT INTO users (
        id, "firstName", "lastName", email, password, role, position, phone, is_active, organization_id, email_verified
      ) VALUES ($1, 'Demo', 'Operator', $2, $3, 'user', 'Operator', '99000001', true, $4, true)
      ON CONFLICT (email) DO UPDATE SET
        password = EXCLUDED.password,
        role = EXCLUDED.role,
        is_active = true,
        organization_id = EXCLUDED.organization_id,
        email_verified = true,
        updated_at = now()
    `,
    [operatorId, operatorEmail, await bcrypt.hash(operatorPassword, 10), organizationId],
  );

  await dataSource.query(
    `
      INSERT INTO projects (
        id, name, description, organization_id, owner_id, status, priority, progress, start_date, due_date, budget
      ) VALUES
        ($1, 'Operations productivity rollout', 'Task, time, work log, and monthly reporting MVP.', $3, $4, 'active', 'high', 62, '2026-06-01', '2026-07-15', 12000000),
        ($2, '5S audit implementation', 'Audit templates, runs, corrective actions, and quality dashboard.', $3, $4, 'active', 'medium', 25, '2026-06-10', '2026-08-01', 4500000)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        organization_id = EXCLUDED.organization_id,
        owner_id = EXCLUDED.owner_id,
        status = EXCLUDED.status,
        priority = EXCLUDED.priority,
        progress = EXCLUDED.progress,
        "updatedAt" = now()
    `,
    [projectOne, projectTwo, organizationId, ownerId],
  );

  await dataSource.query(
    `
      INSERT INTO work_tasks (
        id, title, description, organization_id, project_id, assignee_id, reporter_id, status, priority, due_date, estimated_hours, actual_hours
      ) VALUES
        ($1, 'Connect work log dashboard', 'Show daily work logs and time totals on dashboard.', $4, $5, $7, $7, 'in_progress', 'high', '2026-06-18', 12, 5.5),
        ($2, 'Prepare 5S template library', 'Create 5S, safety, quality, and compliance checklist templates.', $4, $6, $7, $7, 'todo', 'medium', '2026-06-25', 16, 0),
        ($3, 'Monthly report export', 'Export employee and organization monthly summaries.', $4, $5, $7, $7, 'done', 'medium', '2026-06-12', 10, 10)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        organization_id = EXCLUDED.organization_id,
        project_id = EXCLUDED.project_id,
        assignee_id = EXCLUDED.assignee_id,
        reporter_id = EXCLUDED.reporter_id,
        status = EXCLUDED.status,
        priority = EXCLUDED.priority,
        actual_hours = EXCLUDED.actual_hours,
        "updatedAt" = now()
    `,
    [taskOne, taskTwo, taskThree, organizationId, projectOne, projectTwo, ownerId],
  );

  await dataSource.query(
    `
      INSERT INTO work_logs (
        id, organization_id, user_id, project_id, task_id, log_date, summary, blockers, next_steps, hours
      ) VALUES
        ($1, $2, $3, $4, $5, '2026-06-12', 'Dashboard, auth guard, and operations API hardening completed.', 'Runtime DB smoke waits for PostgreSQL.', 'Run migration and token smoke test after DB starts.', 6.5)
      ON CONFLICT (id) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        user_id = EXCLUDED.user_id,
        project_id = EXCLUDED.project_id,
        task_id = EXCLUDED.task_id,
        summary = EXCLUDED.summary,
        blockers = EXCLUDED.blockers,
        next_steps = EXCLUDED.next_steps,
        hours = EXCLUDED.hours,
        "updatedAt" = now()
    `,
    [workLogOne, organizationId, ownerId, projectOne, taskOne],
  );

  await dataSource.query(
    `
      INSERT INTO time_entries (
        id, organization_id, user_id, project_id, task_id, work_date, hours, note
      ) VALUES
        ($1, $2, $3, $4, $5, '2026-06-12', 6.5, 'Backend hardening and verification')
      ON CONFLICT (id) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        user_id = EXCLUDED.user_id,
        project_id = EXCLUDED.project_id,
        task_id = EXCLUDED.task_id,
        hours = EXCLUDED.hours,
        note = EXCLUDED.note,
        "updatedAt" = now()
    `,
    [timeEntryOne, organizationId, ownerId, projectOne, taskOne],
  );

  await dataSource.query(
    `
      INSERT INTO daily_goals (
        id, organization_id, user_id, title, goal_date, completed
      ) VALUES
        ($1, $3, $4, 'Review goal wall API integration', CURRENT_DATE, true),
        ($2, $3, $4, 'Finish carry-over goals and monthly report linkage', CURRENT_DATE, false)
      ON CONFLICT (id) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        user_id = EXCLUDED.user_id,
        title = EXCLUDED.title,
        goal_date = EXCLUDED.goal_date,
        completed = EXCLUDED.completed,
        "updatedAt" = now()
    `,
    [dailyGoalOne, dailyGoalTwo, organizationId, ownerId],
  );

  await dataSource.query(
    `
      INSERT INTO five_s_layouts (
        id, organization_id, name, site, scale, zones, objects
      ) VALUES (
        $1,
        $2,
        'Office 5S launch map',
        'Demo Operations Workspace',
        '1 square = 1 meter',
        $3,
        $4
      )
      ON CONFLICT (id) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        name = EXCLUDED.name,
        site = EXCLUDED.site,
        scale = EXCLUDED.scale,
        zones = EXCLUDED.zones,
        objects = EXCLUDED.objects,
        "updatedAt" = now()
    `,
    [
      fiveSLayoutOne,
      organizationId,
      json([
        {
          id: 'zone-1',
          code: 'A01',
          name: 'Reception',
          color: '#38bdf8',
          x: 52,
          y: 48,
          width: 214,
          height: 132,
          ownerId,
          ownerName: 'Demo Owner',
          contents: 'Visitor desk, waiting chairs, incoming document tray',
          standard: 'Front desk clear, visitor chairs aligned, documents sorted before 17:00.',
          labelText: 'Reception - owner visible at desk',
          stage: 'set_in_order',
          auditFrequency: 'daily',
          lastAuditScore: 88,
          lastAuditAt: '2026-06-24',
          redTagCount: 0,
          lastCleanedAt: '2026-06-24',
        },
        {
          id: 'zone-2',
          code: 'A02',
          name: 'Storage',
          color: '#f59e0b',
          x: 52,
          y: 230,
          width: 214,
          height: 170,
          ownerId,
          ownerName: 'Demo Owner',
          contents: 'Office supplies, cleaning tools, spare labels, PPE',
          standard: 'Every shelf position labeled, min/max stock marked, red-tag box checked weekly.',
          labelText: 'Shelf labels + red-tag area',
          stage: 'sort',
          auditFrequency: 'weekly',
          lastAuditScore: 74,
          lastAuditAt: '2026-06-12',
          redTagCount: 4,
          lastCleanedAt: '2026-06-18',
        },
      ]),
      json([
        { id: 'wall-1', type: 'wall', label: 'Outer wall', x: 32, y: 28, width: 838, height: 10 },
        { id: 'wall-2', type: 'wall', label: 'Outer wall', x: 32, y: 448, width: 838, height: 10 },
        { id: 'door-1', type: 'door', label: 'Main door', x: 112, y: 438, width: 72, height: 18 },
        { id: 'shelf-1', type: 'shelf', label: 'Supply shelf', x: 78, y: 260, width: 150, height: 46 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO audit_templates (
        id, title, description, organization_id, category, industry, questions, is_active
      ) VALUES
        ($1, '5S workplace audit', 'Sort, set in order, shine, standardize, sustain checklist.', $2, '5s', 'Manufacturing', $3, true)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        organization_id = EXCLUDED.organization_id,
        questions = EXCLUDED.questions,
        "updatedAt" = now()
    `,
    [
      auditTemplateOne,
      organizationId,
      json([
        { id: 'sort', text: 'Unused items are removed from the work area.', type: 'score', maxScore: 5 },
        { id: 'set', text: 'Tools and materials have clear locations.', type: 'score', maxScore: 5 },
        { id: 'shine', text: 'Area is clean and defects are visible.', type: 'score', maxScore: 5 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO audit_runs (
        id, organization_id, template_id, auditor_id, project_id, location, answers, score, status
      ) VALUES
        ($1, $2, $3, $4, $5, 'Main production floor', $6, 82, 'submitted')
      ON CONFLICT (id) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        template_id = EXCLUDED.template_id,
        auditor_id = EXCLUDED.auditor_id,
        project_id = EXCLUDED.project_id,
        answers = EXCLUDED.answers,
        score = EXCLUDED.score,
        status = EXCLUDED.status,
        "updatedAt" = now()
    `,
    [
      auditRunOne,
      organizationId,
      auditTemplateOne,
      ownerId,
      projectTwo,
      json([
        { questionId: 'sort', value: 4, note: 'Red-tag area in use.' },
        { questionId: 'set', value: 4, note: 'Labels need refresh.' },
        { questionId: 'shine', value: 5, note: 'Clean and visible.' },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO assessment_templates (
        id, title, description, organization_id, type, status, industry, questions
      ) VALUES
        ($1, 'Daily operations checklist', 'Short supervisor checklist for execution quality.', $2, 'inspection', 'published', 'Operations', $3)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        organization_id = EXCLUDED.organization_id,
        questions = EXCLUDED.questions,
        "updatedAt" = now()
    `,
    [
      assessmentTemplateOne,
      organizationId,
      json([
        { id: 'handover', text: 'Shift handover completed.', type: 'yes_no' },
        { id: 'blockers', text: 'Blockers documented.', type: 'text' },
        { id: 'execution', text: 'Execution quality score.', type: 'score', maxScore: 100 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO assessment_responses (
        id, template_id, organization_id, respondent_id, respondent, department, status, score, answers, submitted_at
      ) VALUES
        ($1, $2, $3, $4, 'Employee User', 'Operations', 'submitted', 87, $5, now())
      ON CONFLICT (id) DO UPDATE SET
        template_id = EXCLUDED.template_id,
        organization_id = EXCLUDED.organization_id,
        respondent_id = EXCLUDED.respondent_id,
        score = EXCLUDED.score,
        answers = EXCLUDED.answers,
        "updatedAt" = now()
    `,
    [
      assessmentResponseOne,
      assessmentTemplateOne,
      organizationId,
      ownerId,
      json([
        { questionId: 'handover', value: true },
        { questionId: 'blockers', value: 'No critical blockers.' },
        { questionId: 'execution', value: 87 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO expenses (
        id, title, organization_id, project_id, category, amount, status, expense_date, submitted_by, note
      ) VALUES
        ($1, 'Dashboard reporting tools', $2, $3, 'software', 450000, 'approved', '2026-06-10', $4, 'Reporting and export preparation.')
      ON CONFLICT (id) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        -- The owner's id, as the server records it: the monthly report finds a person's expenses by id, and the
        -- words "Demo Owner" written here before matched nobody.
        submitted_by = EXCLUDED.submitted_by,
        project_id = EXCLUDED.project_id,
        amount = EXCLUDED.amount,
        status = EXCLUDED.status,
        note = EXCLUDED.note,
        "updatedAt" = now()
    `,
    [expenseOne, organizationId, projectOne, ownerId],
  );

  /*
    The 5S standard the organization starts with: its cadence, its labelling
    rules, its assessment criteria and its checklists. These were a hundred
    Mongolian strings inside a React component, which meant every customer read
    one customer's standard and that customer could not change a word of their
    own without a release. Seeded rather than assumed, and theirs to edit.

    Only when there is nothing there: re-seeding must not overwrite a standard
    somebody has since changed.
  */
  await dataSource.query(
    `
      INSERT INTO five_s_guidelines (id, organization_id, content, records)
      VALUES (gen_random_uuid(), $1, $2, '{}'::jsonb)
      ON CONFLICT DO NOTHING
    `,
    [organizationId, json(defaultGuidelineContent)],
  );

  await dataSource.destroy();
  console.log(`Seeded operations demo data for organization "${organizationId}", owner "${ownerEmail}" and operator "${operatorEmail}".`);
}

seed().catch(async (error) => {
  if (dataSource.isInitialized) {
    await dataSource.destroy();
  }
  console.error(error);
  process.exit(1);
});
