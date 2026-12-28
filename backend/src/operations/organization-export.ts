/**
 * What an organization's export holds: one CSV per table and every attached file (OrganizationExportService writes
 * it, POST /organization-export sends it to the owner).
 *
 * The rule: the owner takes away what they can already open in the application. What people were promised nobody else
 * reads stays out - private notes, a person's own goals and focus sessions, how they feel, their answers to the
 * usability questionnaire - and so do secrets and the system's own bookkeeping.
 *
 * Every table is named here, in EXPORTED or in WITHHELD. organization-export.spec.ts fails for a table in neither, so
 * a new one is decided on when it is made instead of leaking or going missing unnoticed.
 */

export interface ExportedTable {
  /** What the file is, for README.txt: the Mongolian and the English name. */
  mn: string;
  en: string;
  /** Columns that stay behind. */
  without?: string[];
  /** Rows read at a time; small for tables whose rows carry pictures. */
  batch?: number;
}

export const EXPORTED: Record<string, ExportedTable> = {
  organizations: { mn: 'Байгууллагын мэдээлэл, тохиргоо', en: 'The organization and its settings' },
  users: {
    mn: 'Ажилтнууд',
    en: 'People',
    without: ['password', 'verification_token', 'reset_password_token', 'reset_password_expires', 'token_version', 'ended_sessions'],
  },
  // A birth year is shown to others only when its owner says so; the last two are the person's own settings.
  person_profiles: {
    mn: 'Ажилтны ажлын мэдээлэл, ур чадвар, сертификат, CV',
    en: 'Work profiles, skills, certificates, CVs',
    without: ['birth_year', 'show_age', 'notification_email', 'dashboard_layout'],
  },
  invitations: { mn: 'Урилга', en: 'Invitations', without: ['token_hash'] },
  departments: { mn: 'Хэлтэс', en: 'Departments' },
  org_branches: { mn: 'Салбар', en: 'Branches' },
  org_teams: { mn: 'Баг', en: 'Teams' },
  assignment_history: { mn: 'Томилгооны түүх', en: 'Assignment history' },
  projects: { mn: 'Төсөл', en: 'Projects' },
  project_phases: { mn: 'Төслийн үе шат', en: 'Project phases' },
  project_templates: { mn: 'Төслийн загвар', en: 'Project templates' },
  directives: { mn: 'Удирдамж', en: 'Directives' },
  work_tasks: { mn: 'Даалгавар', en: 'Tasks' },
  task_checklist_items: { mn: 'Даалгаврын шалгах жагсаалт', en: 'Task checklists' },
  task_comments: { mn: 'Даалгаврын сэтгэгдэл', en: 'Task comments' },
  blockers: { mn: 'Саад', en: 'Blockers' },
  work_logs: { mn: 'Ажлын бүртгэл', en: 'Work logs' },
  time_entries: { mn: 'Цагийн бүртгэл', en: 'Time entries' },
  // The check-in promises that a feeling is seen by its writer and, if they share it, their own manager.
  weekly_checkins: { mn: 'Долоо хоногийн тэмдэглэл', en: 'Weekly check-ins', without: ['feeling', 'share_feeling'] },
  leave_entries: { mn: 'Чөлөө', en: 'Leave' },
  expenses: { mn: 'Зардал', en: 'Expenses' },
  approval_requests: { mn: 'Хүсэлт, шийдвэр', en: 'Requests and decisions' },
  audit_templates: { mn: '5S аудитын загвар', en: '5S audit templates' },
  audit_runs: { mn: '5S аудит', en: '5S audits' },
  five_s_layouts: { mn: '5S байрны зураг, талбай, улаан шошго', en: '5S floor plan, zones, red tags', batch: 5 },
  five_s_layout_versions: { mn: '5S байрны зургийн хувилбар', en: '5S floor plan versions', batch: 5 },
  five_s_guidelines: { mn: '5S стандарт, бүртгэл', en: '5S standard and registers', batch: 5 },
  gemba_walks: { mn: 'Гемба', en: 'Gemba walks' },
  ideas: { mn: 'Санаа', en: 'Ideas' },
  assessment_templates: { mn: 'Үнэлгээний хуудас', en: 'Assessment templates' },
  assessment_responses: { mn: 'Үнэлгээний хариулт', en: 'Assessment answers' },
  sus_rounds: { mn: 'Хэрэглэхэд хялбар байдлын асуулга (хариултгүй)', en: 'Usability rounds (without answers)' },
  skill_catalog: { mn: 'Ур чадварын жагсаалт', en: 'Skills' },
  position_requirements: { mn: 'Албан тушаал, шаардлага', en: 'Positions and requirements' },
  position_extras: { mn: 'Хавсарсан албан тушаал', en: 'Additional positions' },
  kpis: { mn: 'KPI', en: 'KPIs' },
  performance_reviews: { mn: 'Гүйцэтгэлийн үнэлгээ', en: 'Performance reviews' },
  feedback_360: { mn: '360° санал', en: '360° feedback' },
  development_goals: { mn: 'Хөгжлийн зорилго', en: 'Development goals' },
  credit_entries: { mn: 'Хөгжлийн кредит', en: 'Development credits' },
  me_pillars: { mn: 'Үзүүлэлтийн бүлэг', en: 'Indicator pillars' },
  me_indicators: { mn: 'Үзүүлэлт', en: 'Indicators' },
  me_values: { mn: 'Үзүүлэлтийн утга', en: 'Indicator values' },
  department_outputs: { mn: 'Хэлтсийн бүтээгдэхүүн', en: 'Department output' },
  monthly_report_closes: { mn: 'Хаасан сарын тайлан', en: 'Closed monthly reports', batch: 50 },
  monthly_summaries: { mn: 'Сарын дүгнэлт', en: 'Monthly summaries' },
  report_prep_times: { mn: 'Тайлан бэлтгэсэн хугацаа', en: 'Report preparation times' },
  feedback_messages: { mn: 'Системийн талаарх санал', en: 'Feedback about the product' },
  attachments: { mn: 'Хавсаргасан файлын жагсаалт', en: 'Attached files', without: ['storage_key'] },
  audit_log_entries: { mn: 'Үйлдлийн бүртгэл', en: 'Audit log' },
};

/** Tables that are never exported, and why. */
export const WITHHELD: Record<string, string> = {
  personal_notes: 'read by their author only',
  daily_goals: 'read by their author only',
  focus_sessions: 'read by their author only',
  sus_responses: 'answered on the promise that only totals are read',
  notifications: "each person's own inbox; what it points at is exported",
  push_devices: 'addresses of phones, as good as a secret',
  idempotency_keys: 'kept for a day so that a request sent twice counts once',
};

/** A name every operating system can unpack; the id in front keeps two files of one name apart. */
export const fileEntryName = (id: string, fileName: string) => {
  const safe = fileName
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '');
  // The end is kept, because the extension is what opens the file.
  return `files/${id}-${safe.slice(-100) || 'file'}`;
};

/** README.txt, in both languages: what is here, what is not. */
export const exportReadme = (organization: string, madeAt: string) => {
  const list = (language: 'mn' | 'en') => Object.entries(EXPORTED).map(([table, about]) => `  data/${table}.csv - ${about[language]}`);
  return [
    `${organization} - ${madeAt}`,
    '',
    'Байгууллагын өгөгдөл. CSV файлыг Excel-ээр нээнэ. id багана файлуудыг хооронд нь холбоно.',
    ...list('mn'),
    '  files/ - хавсаргасан файлууд; files/index.csv - файл бүр аль бичлэгт хамаарах, хадгалалтад байгаагүй бол "missing"',
    'Ороогүй зүйл: хувийн тэмдэглэл, хувийн зорилго, төвлөрлийн бүртгэл, сэтгэл санааны үнэлгээ, төрсөн он, нэргүй санал асуулгын хариулт, нууц үг, устгасан бичлэг.',
    'Энэ файлд ажилтнуудын хувийн мэдээлэл бий. Зөвхөн эрх бүхий хүн хадгална.',
    '',
    "The organization's data. The CSV files open in Excel; the id columns link them.",
    ...list('en'),
    '  files/ - attached files; files/index.csv - which record each belongs to, "missing" if the store no longer had it',
    'Not included: private notes, own goals, focus sessions, feelings, birth years, anonymous survey answers, passwords, deleted records.',
    "This file holds people's personal data. Keep it where only those entitled can open it.",
    '',
  ].join('\r\n');
};
