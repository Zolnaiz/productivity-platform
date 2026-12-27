/**
 * The rules of bringing in a list of tasks from a file, without the database: TaskImportService hands over what the
 * organization has, and gets back what each line comes to.
 */
import { TaskImportRowDto } from './dto/task-import.dto';

export const TITLE_MAX = 300;
const PRIORITIES = ['low', 'medium', 'high'];

export type TaskImportError =
  | 'title_missing'
  | 'title_too_long'
  | 'project_too_long'
  | 'assignee_unknown'
  | 'assignee_ambiguous'
  | 'due_date_invalid'
  | 'priority_invalid'
  | 'duplicate';

type Person = { id: string; email: string; firstName?: string; lastName?: string };
type Known = { title: string; projectId?: string | null; assigneeId?: string | null; dueDate?: string | null };

export interface TaskImportInput {
  rows: TaskImportRowDto[];
  /** Those who can be given work: the active people of the organization. */
  people: Person[];
  projects: Array<{ id: string; name: string }>;
  tasks: Known[];
}

export interface CheckedRow {
  row: number;
  title: string;
  description?: string;
  /** The project's id, or its name when it is one to be made. */
  projectId?: string;
  newProject?: string;
  assigneeId?: string;
  dueDate?: string;
  priority: string;
  error?: TaskImportError;
}

/** How names are compared: neither case nor stray spaces make two of one. */
const fold = (text: string | undefined | null) => (text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

const isDay = (text: string) => {
  const day = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
};

/** Everybody the words may mean: an address is one person's, a name (in either order) may be several people's. */
const matching = (people: Person[], words: string) =>
  people.filter((person) =>
    [person.email, `${person.firstName ?? ''} ${person.lastName ?? ''}`, `${person.lastName ?? ''} ${person.firstName ?? ''}`]
      .some((name) => fold(name) === words));

/** The same work twice: so a file sent again, after its bad lines were put right, adds only those. */
const sameness = (title: string, project: string | undefined | null, assigneeId?: string | null, dueDate?: string | null) =>
  JSON.stringify([fold(title), project ?? '', assigneeId ?? '', dueDate ?? '']);

export const checkTaskRows = ({ rows, people, projects, tasks }: TaskImportInput): CheckedRow[] => {
  const projectIds = new Map(projects.map((project) => [fold(project.name), project.id]));
  const seen = new Set(tasks.map((task) => sameness(task.title, task.projectId, task.assigneeId, task.dueDate)));

  return rows.map((row, index) => {
    const title = row.title.trim();
    const project = (row.project ?? '').trim().replace(/\s+/g, ' ');
    const projectId = projectIds.get(fold(project));
    const candidates = fold(row.assignee) ? matching(people, fold(row.assignee)) : [];
    const dueDate = (row.dueDate ?? '').trim();
    const priority = fold(row.priority) || 'medium';
    const checked: CheckedRow = {
      row: index + 1,
      title,
      description: row.description?.trim() || undefined,
      projectId,
      newProject: project && !projectId ? project : undefined,
      assigneeId: candidates[0]?.id,
      dueDate: dueDate || undefined,
      priority,
    };
    const refuse = (error: TaskImportError): CheckedRow => ({ ...checked, error });

    if (!title) return refuse('title_missing');
    if (title.length > TITLE_MAX) return refuse('title_too_long');
    if (project.length > TITLE_MAX) return refuse('project_too_long');
    if (fold(row.assignee) && !candidates.length) return refuse('assignee_unknown');
    if (candidates.length > 1) return refuse('assignee_ambiguous');
    if (dueDate && !isDay(dueDate)) return refuse('due_date_invalid');
    if (!PRIORITIES.includes(priority)) return refuse('priority_invalid');

    const same = sameness(title, projectId ?? fold(project), checked.assigneeId, checked.dueDate);
    if (seen.has(same)) return refuse('duplicate');
    seen.add(same);
    return checked;
  });
};
