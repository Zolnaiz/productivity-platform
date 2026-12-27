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

/**
 * Noon in Ulaanbaatar (04:00 UTC) `days` days back, as the server stamps an
 * area's last audit. Matches the audits seedRecentActivity writes, so an
 * area's "last audited" agrees with its newest audit instead of saying June.
 */
const daysAgoIso = (days: number) => {
  const moment = new Date();
  moment.setUTCHours(4, 0, 0, 0);
  moment.setUTCDate(moment.getUTCDate() - days);
  return moment.toISOString();
};

async function seed() {
  await dataSource.initialize();
  const ownerPasswordHash = await bcrypt.hash(ownerPassword, 10);

  await dataSource.query(
    `
      INSERT INTO organizations (
        id, name, description, contact_email, phone, features, settings, is_active
      ) VALUES (
        $1,
        'Демо үйлдвэр ХХК',
        'Бүтээмж, 5S, аудит, сарын тайлангийн демо байгууллага.',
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
        'Сарнай',
        'Бат',
        $2,
        $3,
        'organization_admin',
        'Үйлдвэрийн дарга',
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
      ) VALUES ($1, 'Тэмүүлэн', 'Дорж', $2, $3, 'user', 'Оператор', '99000001', true, $4, true)
      ON CONFLICT (email) DO UPDATE SET
        "firstName" = EXCLUDED."firstName",
        "lastName" = EXCLUDED."lastName",
        position = EXCLUDED.position,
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
        ($1, 'Бүтээмжийн системийг нэвтрүүлэх', 'Ажил, цаг, өдрийн бүртгэл, сарын тайланг нэвтрүүлэх.', $3, $4, 'active', 'high', 62, '2026-06-01', '2026-07-15', 12000000),
        ($2, '5S аудит нэвтрүүлэх', 'Шалгах хуудас, аудит, засах ажил, чанарын самбар.', $3, $4, 'active', 'medium', 25, '2026-06-10', '2026-08-01', 4500000)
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
        ($1, 'Өдрийн бүртгэлийг самбарт холбох', 'Өдрийн бүртгэл, цагийн нийлбэрийг самбарт харуулах.', $4, $5, $7, $7, 'in_progress', 'high', '2026-06-18', 12, 5.5),
        ($2, '5S шалгах хуудасны сан бэлтгэх', '5S, аюулгүй ажиллагаа, чанарын шалгах хуудас бэлтгэх.', $4, $6, $7, $7, 'todo', 'medium', '2026-06-25', 16, 0),
        ($3, 'Сарын тайлан экспортлох', 'Ажилтан, байгууллагын сарын нэгтгэлийг экспортлох.', $4, $5, $7, $7, 'done', 'medium', '2026-06-12', 10, 10)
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
        ($1, $2, $3, $4, $5, '2026-06-12', 'Самбар, нэвтрэх эрхийн шалгалт, API-ийн сайжруулалт дууссан.', 'Өгөгдлийн сан асахыг хүлээж байна.', 'Сан асмагц migration ба шалгалтыг ажиллуулна.', 6.5)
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
        ($1, $2, $3, $4, $5, '2026-06-12', 6.5, 'Backend-ийн сайжруулалт, шалгалт')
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
        ($1, $3, $4, 'Зорилгын самбарын холболтыг шалгах', CURRENT_DATE, true),
        ($2, $3, $4, 'Үлдсэн зорилго, сарын тайлангийн холбоосыг дуусгах', CURRENT_DATE, false)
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
        'Оффисын 5S зураглал',
        'Демо үйлдвэр ХХК',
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
          name: 'Хүлээн авах',
          color: '#38bdf8',
          x: 52,
          y: 48,
          width: 214,
          height: 132,
          ownerId,
          ownerName: 'Сарнай Бат',
          contents: 'Зочны ширээ, хүлээлгийн сандал, ирсэн бичгийн тавиур',
          standard: 'Ширээ цэвэр, сандал эгнээндээ, бичиг баримтыг 17:00-аас өмнө ангилна.',
          labelText: 'Хүлээн авах - хариуцагч ширээн дээр',
          stage: 'set_in_order',
          auditFrequency: 'daily',
          lastAuditScore: 92,
          lastAuditAt: daysAgoIso(2),
          redTagCount: 0,
          lastCleanedAt: daysAgoIso(1),
        },
        {
          id: 'zone-2',
          code: 'A02',
          name: 'Агуулах',
          color: '#f59e0b',
          x: 52,
          y: 230,
          width: 214,
          height: 170,
          ownerId,
          ownerName: 'Сарнай Бат',
          contents: 'Бичгийн хэрэгсэл, цэвэрлэгээний хэрэгсэл, нөөц шошго, хамгаалах хэрэгсэл',
          standard: 'Тавиур бүр шошготой, нөөцийн доод/дээд хэмжээ тэмдэглэсэн, улаан шошгоны хайрцгийг долоо хоног бүр шалгана.',
          labelText: 'Тавиурын шошго + улаан шошгоны талбай',
          stage: 'sort',
          auditFrequency: 'weekly',
          lastAuditScore: 86,
          lastAuditAt: daysAgoIso(1),
          // The four tags themselves, not only their number: the web fell back to the number and the phone, which
          // lists tags, said there were none.
          redTags: [
            ['red-tag-1', 'Эзэнгүй хайрцаг'],
            ['red-tag-2', 'Эвдэрсэн сандал'],
            ['red-tag-3', 'Хуучин маягтууд'],
            ['red-tag-4', 'Хоосон хэвлэгчийн хор'],
          ].map(([id, title]) => ({ id, title, disposition: '', status: 'open', createdAt: daysAgoIso(1) })),
          redTagCount: 4,
          lastCleanedAt: daysAgoIso(3),
        },
      ]),
      json([
        { id: 'wall-1', type: 'wall', label: 'Гадна хана', x: 32, y: 28, width: 838, height: 10 },
        { id: 'wall-2', type: 'wall', label: 'Гадна хана', x: 32, y: 448, width: 838, height: 10 },
        { id: 'door-1', type: 'door', label: 'Гол хаалга', x: 112, y: 438, width: 72, height: 18 },
        { id: 'shelf-1', type: 'shelf', label: 'Нөөцийн тавиур', x: 78, y: 260, width: 150, height: 46 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO audit_templates (
        id, title, description, organization_id, category, industry, questions, is_active
      ) VALUES
        ($1, '5S ажлын байрны аудит', 'Ангилах, цэгцлэх, цэвэрлэх, стандартчилах, хэвшүүлэх шалгах хуудас.', $2, '5s', 'Manufacturing', $3, true)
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
        { id: 'sort', text: 'Хэрэггүй зүйлсийг ажлын талбайгаас зайлуулсан.', type: 'score', maxScore: 5 },
        { id: 'set', text: 'Багаж, материал тодорхой байрлалтай.', type: 'score', maxScore: 5 },
        { id: 'shine', text: 'Талбай цэвэр, гэмтэл согог харагдахуйц.', type: 'score', maxScore: 5 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO audit_runs (
        id, organization_id, template_id, auditor_id, project_id, location, answers, score, status
      ) VALUES
        ($1, $2, $3, $4, $5, 'Үйлдвэрийн гол цех', $6, 82, 'submitted')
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
        { questionId: 'sort', value: 4, note: 'Улаан шошгоны талбай ашиглагдаж байна.' },
        { questionId: 'set', value: 4, note: 'Шошгыг шинэчлэх хэрэгтэй.' },
        { questionId: 'shine', value: 5, note: 'Цэвэр, харагдахуйц.' },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO assessment_templates (
        id, title, description, organization_id, type, status, industry, questions
      ) VALUES
        ($1, 'Өдөр тутмын шалгах хуудас', 'Гүйцэтгэлийн чанарын товч шалгах хуудас.', $2, 'inspection', 'published', 'Operations', $3)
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
        { id: 'handover', text: 'Ээлж хүлээлцсэн.', type: 'yes_no' },
        { id: 'blockers', text: 'Саад бэрхшээлийг бичсэн.', type: 'text' },
        { id: 'execution', text: 'Гүйцэтгэлийн чанарын оноо.', type: 'score', maxScore: 100 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO assessment_responses (
        id, template_id, organization_id, respondent_id, respondent, department, status, score, answers, submitted_at
      ) VALUES
        ($1, $2, $3, $4, 'Сарнай Бат', 'Үйл ажиллагаа', 'submitted', 87, $5, now())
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
        { questionId: 'blockers', value: 'Ноцтой саад алга.' },
        { questionId: 'execution', value: 87 },
      ]),
    ],
  );

  await dataSource.query(
    `
      INSERT INTO expenses (
        id, title, organization_id, project_id, category, amount, status, expense_date, submitted_by, note
      ) VALUES
        ($1, 'Тайлангийн програм хангамж', $2, $3, 'software', 450000, 'approved', '2026-06-10', $4, 'Тайлан, экспорт бэлтгэх.')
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

  await seedRecentActivity();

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

/**
 * The last two weeks of work, dated from the day the seed runs.
 *
 * Everything above is dated June, so the monthly report of any later month -
 * the one shown at a demo - read "not enough data" for nearly every measure.
 * These records give K1 and K3-K6 something to count: finished tasks (one
 * late), zone audits, an audit follow-up closed with its root cause, weekly
 * write-ups and work logs tied to tasks. They are demo records, not results
 * of a pilot, and must be presented as such.
 *
 * Fixed ids, so seeding again moves them to the new dates rather than adding
 * more. Run within the month being shown: the first days of a month put part
 * of them in the month before.
 */
async function seedRecentActivity() {
  // A moment on a day N days back: noon in Ulaanbaatar (04:00 UTC), so it is
  // the same calendar day there, where the report counts its days.
  const at = (daysAgo: number) => `((CURRENT_DATE - ${daysAgo}) + time '04:00') AT TIME ZONE 'UTC'`;
  const day = (daysAgo: number) => `(CURRENT_DATE - ${daysAgo})`;
  const id = (n: number) => `d1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  // Zone audits (K3): A02 low, then fixed and audited again; A01 twice.
  const audits = [
    { n: 1, zone: 'zone-2', place: 'A02 - Агуулах', daysAgo: 8, score: 70, note: 'Улаан шошготой зүйлс тавиурын хажууд хуримтлагдсан.' },
    { n: 2, zone: 'zone-1', place: 'A01 - Хүлээн авах', daysAgo: 6, score: 88, note: 'Ширээ цэвэр, нэг сандал эгнээнээс гарсан.' },
    { n: 3, zone: 'zone-1', place: 'A01 - Хүлээн авах', daysAgo: 2, score: 92, note: 'Стандартын дагуу.' },
    { n: 4, zone: 'zone-2', place: 'A02 - Агуулах', daysAgo: 1, score: 86, note: 'Улаан шошгоны зүйлсийг шийдвэрлэсэн, тавиур шошготой.' },
  ];
  for (const audit of audits) {
    await dataSource.query(
      `
        INSERT INTO audit_runs (
          id, organization_id, template_id, auditor_id, project_id, location, answers, score, status, zone_id, "createdAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'submitted', $9, ${at(audit.daysAgo)}, ${at(audit.daysAgo)})
        ON CONFLICT (id) DO UPDATE SET
          location = EXCLUDED.location,
          answers = EXCLUDED.answers,
          score = EXCLUDED.score,
          status = EXCLUDED.status,
          zone_id = EXCLUDED.zone_id,
          "createdAt" = EXCLUDED."createdAt",
          "updatedAt" = EXCLUDED."updatedAt"
      `,
      [
        id(audit.n),
        organizationId,
        auditTemplateOne,
        operatorId,
        projectTwo,
        audit.place,
        json([{ questionId: 'sort', value: Math.round(audit.score / 20), note: audit.note }]),
        audit.score,
        audit.zone,
      ],
    );
  }

  // Finished tasks (K1): five on time, one late (due 6 days ago, done 4 days
  // ago). The last is A02's follow-up (K4), raised by its low audit, closed in
  // three days with the cause written down.
  const tasks = [
    { n: 11, title: 'Агуулахын тавиурт шошго наах', who: operatorId, due: 9, created: 14, done: 10 },
    { n: 12, title: 'Хүлээн авах ширээний бичиг баримтыг ангилах', who: operatorId, due: 7, created: 12, done: 7 },
    { n: 13, title: 'Гал унтраагуурын шалгалтын хуудас шинэчлэх', who: operatorId, due: 6, created: 11, done: 4 },
    { n: 14, title: 'Ээлж хүлээлцэх хуудас бэлтгэх', who: ownerId, due: 3, created: 9, done: 3 },
    { n: 15, title: 'Цэвэрлэгээний хуваарийг ханан дээр өлгөх', who: operatorId, due: 2, created: 6, done: 2 },
  ];
  for (const task of tasks) {
    await dataSource.query(
      `
        INSERT INTO work_tasks (
          id, title, organization_id, project_id, assignee_id, reporter_id, status, priority, due_date,
          estimated_hours, actual_hours, completed_at, "createdAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, $6, 'done', 'medium', ${day(task.due)}, 2, 2, ${at(task.done)}, ${at(task.created)}, ${at(task.done)})
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          assignee_id = EXCLUDED.assignee_id,
          status = EXCLUDED.status,
          due_date = EXCLUDED.due_date,
          completed_at = EXCLUDED.completed_at,
          "createdAt" = EXCLUDED."createdAt",
          "updatedAt" = EXCLUDED."updatedAt"
      `,
      [id(task.n), task.title, organizationId, projectTwo, task.who, ownerId],
    );
  }
  await dataSource.query(
    `
      INSERT INTO work_tasks (
        id, title, title_key, title_params, organization_id, project_id, assignee_id, reporter_id, status, priority,
        due_date, source_type, source_id, root_cause, completed_at, "createdAt", "updatedAt"
      ) VALUES (
        $1, '5S follow-up: A02 - Агуулах', 'raised.auditFollowUp', $2, $3, $4, $5, $6, 'done', 'high',
        ${day(5)}, 'audit_run', $7, $8, ${at(5)}, ${at(8)}, ${at(5)}
      )
      ON CONFLICT (id) DO UPDATE SET
        title_params = EXCLUDED.title_params,
        status = EXCLUDED.status,
        due_date = EXCLUDED.due_date,
        root_cause = EXCLUDED.root_cause,
        completed_at = EXCLUDED.completed_at,
        "createdAt" = EXCLUDED."createdAt",
        "updatedAt" = EXCLUDED."updatedAt"
    `,
    [
      id(16),
      json({ place: 'A02 - Агуулах' }),
      organizationId,
      projectTwo,
      operatorId,
      ownerId,
      id(1),
      'Улаан шошготой зүйлийг шийдэх хүн, хугацаа тогтоогоогүй байсан. Долоо хоног бүрийн баасан гарагт шийдвэрлэдэг болгов.',
    ],
  );

  // Work logs tied to the tasks they were about (K5).
  const logs = [
    { n: 21, task: 11, daysAgo: 10, summary: 'Агуулахын 12 тавиурт шошго наалаа.', hours: 3 },
    { n: 22, task: 12, daysAgo: 7, summary: 'Ирсэн бичгийг ангилж, архивын хавтсанд хийв.', hours: 2 },
    { n: 23, task: 13, daysAgo: 4, summary: 'Гал унтраагуурын 6 цэгийг шалгаж хуудсыг шинэчлэв.', hours: 2.5 },
    { n: 24, task: 15, daysAgo: 2, summary: 'Цэвэрлэгээний хуваарийг хэвлэж өлгөв.', hours: 1 },
  ];
  for (const log of logs) {
    await dataSource.query(
      `
        INSERT INTO work_logs (id, organization_id, user_id, project_id, task_id, log_date, summary, hours)
        VALUES ($1, $2, $3, $4, $5, ${day(log.daysAgo)}, $6, $7)
        ON CONFLICT (id) DO UPDATE SET
          task_id = EXCLUDED.task_id,
          log_date = EXCLUDED.log_date,
          summary = EXCLUDED.summary,
          hours = EXCLUDED.hours,
          "updatedAt" = now()
      `,
      [id(log.n), organizationId, operatorId, projectTwo, id(log.task), log.summary, log.hours],
    );
  }

  // Weekly write-ups (K6), for the weeks that started on the last two
  // Mondays. A week somebody already wrote up is left as they wrote it.
  const checkins = [
    { n: 31, who: operatorId, weeksAgo: 1, progress: 'Агуулахын тавиурыг шошголж, хүлээн авахын бичгийг ангилав.', feeling: 4 },
    { n: 32, who: ownerId, weeksAgo: 1, progress: 'A02-ын аудитаар гарсан засах ажлыг хуваарилав.', feeling: 3 },
    { n: 33, who: operatorId, weeksAgo: 0, progress: 'Гал унтраагуурын хуудсыг шинэчилж, A02-ыг дахин аудитлав.', feeling: 4 },
  ];
  for (const checkin of checkins) {
    await dataSource.query(
      `
        INSERT INTO weekly_checkins (id, organization_id, user_id, week, progress, plans, problems, feeling, share_feeling)
        VALUES ($1, $2, $3, (date_trunc('week', CURRENT_DATE)::date - ${7 * checkin.weeksAgo}), $4, '', '', $5, false)
        ON CONFLICT DO NOTHING
      `,
      [id(checkin.n), organizationId, checkin.who, checkin.progress, checkin.feeling],
    );
  }
}

seed().catch(async (error) => {
  if (dataSource.isInitialized) {
    await dataSource.destroy();
  }
  console.error(error);
  process.exit(1);
});
