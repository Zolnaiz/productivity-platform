/**
 * /projects - projects with progress, budget and their tasks; create, edit, delete.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Input from '../components/common/Input';
import Modal from '../components/common/Modal';
import Select from '../components/common/Select';
import { ifAllowed } from '../services/ifAllowed';
import { operationsService } from '../services/operations.service';
import { Project, TimeEntry, WorkLog, WorkTask } from '../types/operations.types';
import { isProjectLate, summariseProject } from '../components/projects/projectProgress';
import { localDay } from '../utils/localDay';
import { useAuth } from '../contexts/AuthContext';
import { useOneSend } from '../hooks/useOneSend';
import { FromTemplateButton } from '../components/projects/ProjectTemplates';
import TrashPanel from '../components/projects/TrashPanel';

const statusKey: Record<string, string> = {
  planned: 'projects.statusPlanned',
  active: 'projects.statusActive',
  on_hold: 'projects.statusOnHold',
  completed: 'projects.statusCompleted',
  cancelled: 'projects.statusCancelled',
};

/** Each stage in a colour of its own, so the list reads at a glance. */
const statusTone: Record<string, string> = {
  planned: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  active: 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  on_hold: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  completed: 'bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200',
  cancelled: 'bg-gray-100 text-gray-600 line-through dark:bg-gray-800 dark:text-gray-400',
};

/** What the list shows: the work still going on, unless asked for more. */
type Show = 'open' | 'completed' | 'all';
const isOpen = (project: Project) => project.status !== 'completed' && project.status !== 'cancelled';

const ProjectsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  // The server refuses these to anybody else, so they are offered only where they would work.
  const canUpdate = hasPermission('projects:update');
  const canDelete = hasPermission('projects:delete');
  const canCreate = hasPermission('projects:create');
  const canSeeTrash = hasPermission('tasks:delete');
  const [show, setShow] = useState<Show>('open');
  const { t } = useTranslation();
  const [projects, setProjects] = useState<Project[]>([]);
  /**
   * The records a project's state is actually made of.
   *
   * Loaded here rather than computed on the server because they are already
   * fetched elsewhere in the app and the numbers have to agree with the task
   * board — one set of records, read the same way.
   */
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [projectPendingDelete, setProjectPendingDelete] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const { sending, sendOnce } = useOneSend();
  /** Each project's progress as the server holds it, while its slider is being moved. */
  const progressBefore = useRef(new Map<string, number>());
  const [draft, setDraft] = useState({
    name: '',
    description: '',
    dueDate: '',
    priority: 'medium',
  });

  useEffect(() => {
    let active = true;

    const loadProjects = async () => {
      try {
        const [data, taskData, entryData, logData] = await Promise.all([
          operationsService.getProjects(),
          operationsService.getTasks(),
          ifAllowed(operationsService.getTimeEntries()),
          ifAllowed(operationsService.getWorkLogs()),
        ]);

        if (!active) return;

        setProjects(data);
        setTasks(taskData);
        setTimeEntries(entryData);
        setWorkLogs(logData);
      } catch {
        if (active) setError(t('projects.loadFailed'));
      } finally {
        if (active) setLoading(false);
      }
    };

    loadProjects();

    return () => {
      active = false;
    };
  }, []);

  /** Today, decided once: two cards must not disagree about what is overdue. */
  const today = localDay();

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) return;
    setCreateError(null);

    const fields: Omit<Project, 'id'> = {
      name: draft.name,
      description: draft.description,
      // No date is no date. An empty string was sent as one, the server
      // refused it, and every project without a due date failed to save.
      dueDate: draft.dueDate || undefined,
      priority: draft.priority,
      status: 'planned',
      progress: 0,
    };

    try {
      const saved = await operationsService.createProject(fields);
      setProjects((current) => [saved, ...current]);
    } catch {
      // Said in the dialog, which stays open with what was typed.
      setCreateError(t('projects.saveFailed'));
      return;
    }
    setDraft({ name: '', description: '', dueDate: '', priority: 'medium' });
    setCreateOpen(false);
  };

  const change = (id: string, changes: Partial<Project>) =>
    setProjects((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));

  /** The slider while it moves: on screen only. Sent on every step, a drag was a hundred requests, landing in any order. */
  const moveProgress = (project: Project, progress: number) => {
    if (!progressBefore.current.has(project.id)) progressBefore.current.set(project.id, project.progress);
    change(project.id, { progress });
  };

  /** The slider let go of: the value it stopped at is sent, and put back if the server says no. */
  const saveProgress = async (project: Project, progress: number) => {
    const before = progressBefore.current.get(project.id);
    progressBefore.current.delete(project.id);
    if (before === undefined || before === progress) return;
    setError(null);

    try {
      await operationsService.updateProject(project.id, { progress });
    } catch {
      change(project.id, { progress: before });
      setError(t('projects.progressFailed'));
    }
  };

  const updateStatus = async (project: Project, status: Project['status']) => {
    setError(null);
    change(project.id, { status });

    try {
      await operationsService.updateProject(project.id, { status });
    } catch {
      // The card goes back to what is stored rather than showing a status nobody else sees.
      change(project.id, { status: project.status });
      setError(t('projects.statusFailed'));
    }
  };

  /** After something comes back from the trash: the projects and tasks are read again, so its card shows. */
  const reloadAfterRestore = async () => {
    try {
      const [data, taskData] = await Promise.all([operationsService.getProjects(), operationsService.getTasks()]);
      setProjects(data);
      setTasks(taskData);
    } catch {
      setError(t('projects.loadFailed'));
    }
  };

  const deleteProject = async (project: Project) => {
    setError(null);
    const previousProjects = projects;
    setProjects((current) => current.filter((item) => item.id !== project.id));
    setDeleting(true);

    try {
      await operationsService.deleteProject(project.id);
      setProjectPendingDelete(null);
    } catch {
      setProjects(previousProjects);
      setError(t('projects.deleteFailed'));
      setProjectPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="page-title">{t('projects.title')}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('projects.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && <FromTemplateButton />}
          {canCreate && (
            <Button icon={Plus} type="button" onClick={() => setCreateOpen(true)}>
              {t('projects.newProject')}
            </Button>
          )}
        </div>
      </div>

      <div role="radiogroup" aria-label={t('projects.show.label')} className="flex flex-wrap gap-2">
        {(['open', 'completed', 'all'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={show === key}
            onClick={() => setShow(key)}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              show === key
                ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900'
                : 'border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800'
            }`}
          >
            {t(`projects.show.${key}`)}{' '}
            <span className="tabular-nums">
              ({key === 'all' ? projects.length : projects.filter((project) => (key === 'open' ? isOpen(project) : !isOpen(project))).length})
            </span>
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {loading && (
          <Card loading>
            <div />
          </Card>
        )}
        {!loading && projects.length === 0 && (
          <Card>
            <div className="text-sm text-gray-600 dark:text-gray-400">
              {t('projects.empty')}
            </div>
          </Card>
        )}
        {projects
          .filter((project) => (show === 'all' ? true : show === 'open' ? isOpen(project) : !isOpen(project)))
          // Late first, then soonest due; no date last.
          .sort(
            (a, b) =>
              Number(isProjectLate(b, today)) - Number(isProjectLate(a, today)) ||
              (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
          )
          .map((project) => {
          const summary = summariseProject(project, tasks, timeEntries, workLogs, today);
          const counted = summary.progress.source === 'tasks';
          const late = isProjectLate(project, today);

          return (
          <Card key={project.id}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{project.name}</h2>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{project.description}</p>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${statusTone[project.status] ?? statusTone.planned}`}>
                {t(statusKey[project.status] ?? '', { defaultValue: project.status })}
              </span>
            </div>

            <div className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <div className="text-gray-500">{t('projects.priority')}</div>
                <div className="font-medium">
                  {t(`tasks.priorities.${project.priority}`, { defaultValue: project.priority })}
                </div>
              </div>
              <div>
                <div className="text-gray-500">{t('projects.dueDate')}</div>
                <div className={`font-medium ${late ? 'text-red-700 dark:text-red-400' : ''}`}>
                  {project.dueDate || '-'}
                  {late && <span className="ml-1 text-xs">{t('projects.late')}</span>}
                </div>
              </div>
              <div>
                <div className="text-gray-500">{t('projects.progress')}</div>
                <div className="font-medium">{summary.progress.percent}%</div>
              </div>
            </div>

            <div className="mt-4 h-2 rounded-full bg-gray-100 dark:bg-gray-700">
              <div
                className={`h-2 rounded-full ${counted ? 'bg-blue-600' : 'bg-gray-400 dark:bg-gray-500'}`}
                style={{ width: `${summary.progress.percent}%` }}
              />
            </div>
            {/*
              Where the number came from, said out loud. It used to be a slider
              somebody dragged, and the dashboard reported that figure as
              though it had been measured.
            */}
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {counted
                ? t('projects.progressFromTasks', {
                    done: summary.progress.done,
                    total: summary.progress.total,
                  })
                : t('projects.progressEstimated')}
            </p>

            {counted && (
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-gray-500">{t('projects.openTasks')}</div>
                  <div className="font-medium tabular-nums">{summary.open}</div>
                </div>
                <div>
                  <div className="text-gray-500">{t('projects.inProgress')}</div>
                  <div className="font-medium tabular-nums">{summary.inProgress}</div>
                </div>
                <div>
                  <div className="text-gray-500">{t('projects.overdueTasks')}</div>
                  <div
                    className={`font-medium tabular-nums ${
                      summary.overdue ? 'text-red-700 dark:text-red-400' : ''
                    }`}
                  >
                    {summary.overdue}
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">{t('projects.hours')}</div>
                  <div className="font-medium tabular-nums">
                    {summary.hoursLogged.toFixed(1)}
                    {summary.hoursEstimated > 0 && (
                      <span className="text-gray-500">
                        {' '}
                        / {summary.hoursEstimated.toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {counted && Boolean(summary.unassigned) && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                {t('projects.unassignedWarning', { count: summary.unassigned })}
              </p>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {/*
                The slider is offered only while there is nothing to count. Once
                a project has tasks, dragging a number over the top of them is
                how a status report ends up disagreeing with the task board.
              */}
              {!counted && canUpdate && (
                <label className="text-sm text-gray-600 dark:text-gray-400">
                  {t('projects.progressEstimate')}
                  <input
                    className="mt-1 w-full"
                    type="range"
                    min="0"
                    max="100"
                    value={project.progress}
                    onChange={(event) => moveProgress(project, Number(event.target.value))}
                    onPointerUp={(event) => void saveProgress(project, Number(event.currentTarget.value))}
                    onKeyUp={(event) => void saveProgress(project, Number(event.currentTarget.value))}
                    onBlur={(event) => void saveProgress(project, Number(event.currentTarget.value))}
                  />
                </label>
              )}
              {canUpdate && (
              <Select
                label={t('projects.status')}
                aria-label={t('projects.statusFor', { name: project.name })}
                value={project.status}
                onChange={(event) => updateStatus(project, event.target.value as Project['status'])}
              >
                <option value="planned">{t('projects.statusPlanned')}</option>
                <option value="active">{t('projects.statusActive')}</option>
                <option value="on_hold">{t('projects.statusOnHold')}</option>
                <option value="completed">{t('projects.statusCompleted')}</option>
                <option value="cancelled">{t('projects.statusCancelled')}</option>
              </Select>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              {/*
                From the project to its work: the board, narrowed to this
                project, where new tasks are filed under it. Preparing a
                project's work used to mean leaving the project and hoping to
                remember which one it was.
              */}
              <div className="flex flex-wrap gap-4">
                {/* The plan: phases, steps in order, what waits for what (PLAN_V2 M2). */}
                <Link
                  to={`/projects/${project.id}/plan`}
                  className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
                >
                  {t('projects.openPlan')}
                </Link>
                <Link
                  to={`/tasks?project=${project.id}`}
                  className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
                >
                  {t('projects.planWork')}
                </Link>
              </div>
              {canDelete && (
                <button
                  type="button"
                  className="text-sm text-gray-600 hover:text-red-700 hover:underline dark:text-gray-400 dark:hover:text-red-300"
                  aria-label={t('projects.deleteFor', { name: project.name })}
                  onClick={() => setProjectPendingDelete(project)}
                >
                  {t('projects.deleteProject')}
                </button>
              )}
            </div>
          </Card>
          );
        })}
      </div>

      {canSeeTrash && <TrashPanel canRestoreProjects={canDelete} onRestored={reloadAfterRestore} />}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={t('projects.newProject')}>
        <form id="new-project-form" onSubmit={(event) => void sendOnce(() => handleCreate(event))} className="space-y-4">
          <Input
            label={t('projects.name')}
            placeholder={t('projects.name')}
            value={draft.name}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            required
          />
          <Input
            label={t('projects.description')}
            placeholder={t('projects.description')}
            value={draft.description}
            onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
          />
          <Input
            label={t('projects.dueDate')}
            type="date"
            value={draft.dueDate}
            onChange={(event) => setDraft((current) => ({ ...current, dueDate: event.target.value }))}
          />
          {createError && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-300">
              {createError}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={sending}>{t('projects.addProject')}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(projectPendingDelete)}
        title={t('projects.deleteConfirmTitle')}
        message={
          <>
            <strong className="text-gray-900 dark:text-white">{projectPendingDelete?.name}</strong>{' '}
            {t('projects.deleteWarning')}
          </>
        }
        confirmLabel={t('projects.deleteProject')}
        destructive
        loading={deleting}
        onConfirm={() => projectPendingDelete && deleteProject(projectPendingDelete)}
        onCancel={() => setProjectPendingDelete(null)}
      />
    </div>
  );
};

export default ProjectsPage;
