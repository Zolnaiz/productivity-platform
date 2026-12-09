/**
 * The trash (PLAN_V2 M2): a deleted project or task can be brought back for 30 days. Deleting has always been soft
 * (the row keeps `deletedAt`), so nothing is erased here either: after 30 days an item simply leaves the trash and
 * can no longer be restored from the screen, while the row stays for the audit trail. TrashService reads the rows;
 * these rules decide what is still in the trash, how long it has left, and whether a task must wait for its project.
 */

export const TRASH_DAYS = 30;
/** The most rows one list returns; the trash is for mistakes, not an archive. */
export const MAX_TRASH = 200;

const DAY = 24 * 60 * 60 * 1000;

/** Items deleted after this moment are still in the trash. */
export const trashCutoff = (now: Date): Date => new Date(now.getTime() - TRASH_DAYS * DAY);

export const inTrash = (deletedAt: Date | null | undefined, now: Date): boolean =>
  Boolean(deletedAt) && (deletedAt as Date).getTime() > trashCutoff(now).getTime();

/**
 * Whole days left before the item leaves the trash; 0 on its last day. `deletedAt` is stamped by the database's
 * clock and `now` by the server's, so a database a moment ahead would make the elapsed time negative and the item
 * look as if it had a 31st day; elapsed time therefore never counts below zero.
 */
export const daysLeft = (deletedAt: Date, now: Date): number =>
  Math.max(0, TRASH_DAYS - 1 - Math.floor(Math.max(0, now.getTime() - deletedAt.getTime()) / DAY));

export type TrashKind = 'project' | 'task';

export interface TrashItem {
  kind: TrashKind;
  id: string;
  name: string;
  deletedAt: string;
  daysLeft: number;
  /** A task's project, when it has one. */
  projectId: string | null;
  projectName: string | null;
  /** A task whose project is itself in the trash comes back after the project. */
  waitsForProject: boolean;
}

type DeletedProject = { id: string; name: string; deletedAt?: Date | null };
type DeletedTask = { id: string; title: string; projectId?: string | null; deletedAt?: Date | null };

/** Projects and tasks still in the trash, the latest deleted first. */
export const trashList = (
  projects: DeletedProject[],
  tasks: DeletedTask[],
  projectNames: Map<string, string>,
  now: Date,
): TrashItem[] => {
  const deletedProjects = new Set(projects.filter((project) => inTrash(project.deletedAt, now)).map((project) => project.id));
  const items: TrashItem[] = [
    ...projects
      .filter((project) => inTrash(project.deletedAt, now))
      .map((project) => ({
        kind: 'project' as const,
        id: project.id,
        name: project.name,
        deletedAt: (project.deletedAt as Date).toISOString(),
        daysLeft: daysLeft(project.deletedAt as Date, now),
        projectId: null,
        projectName: null,
        waitsForProject: false,
      })),
    ...tasks
      .filter((task) => inTrash(task.deletedAt, now))
      .map((task) => ({
        kind: 'task' as const,
        id: task.id,
        name: task.title,
        deletedAt: (task.deletedAt as Date).toISOString(),
        daysLeft: daysLeft(task.deletedAt as Date, now),
        projectId: task.projectId ?? null,
        projectName: task.projectId ? projectNames.get(task.projectId) ?? null : null,
        waitsForProject: Boolean(task.projectId && deletedProjects.has(task.projectId)),
      })),
  ];
  return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)).slice(0, MAX_TRASH);
};
