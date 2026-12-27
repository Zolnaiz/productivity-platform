/**
 * /tasks - everybody's work as a board, a list or a month, and /tasks/:taskId - the same with one task open beside it.
 *
 * What the board is narrowed to and which task is open are in the address, so a figure on the home page, a notice or a
 * colleague's link opens exactly what it speaks of. The records and every change to them are useTaskList's; the
 * rules of what is shown where are components/tasks/board.ts; this page puts them together.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Modal from '../components/common/Modal';
import ViewSwitch from '../components/common/ViewSwitch';
import { raisedTitle } from '../components/common/raisedText';
import {
  BoardFilter, byFinished, bySoonest, finishedThisWeek, inScope, isLate, isOpen, shownBy, TASK_COLUMNS,
} from '../components/tasks/board';
import ImportTasks from '../components/tasks/ImportTasks';
import NewTaskForm, { TASK_PRIORITIES, TaskDraft } from '../components/tasks/NewTaskForm';
import TaskCard from '../components/tasks/TaskCard';
import TaskColumn from '../components/tasks/TaskColumn';
import TaskDetails from '../components/tasks/TaskDetails';
import TaskFilters from '../components/tasks/TaskFilters';
import TaskMonth from '../components/tasks/TaskMonth';
import TaskPanel from '../components/tasks/TaskPanel';
import TaskTable from '../components/tasks/TaskTable';
import { useTaskList } from '../components/tasks/useTaskList';
import { useAuth } from '../contexts/AuthContext';
import { isDemoMode } from '../services/api';
import { fiveSLayoutService } from '../services/fiveSLayout.service';
import { FiveSLayoutPlan } from '../types/fiveS.types';
import { WorkTask } from '../types/operations.types';
import { memberName } from '../types/people.types';
import { localDay } from '../utils/localDay';

const VIEWS = ['board', 'list', 'calendar'] as const;
type View = (typeof VIEWS)[number];
const VIEW_KEY = 'tasks-view';

const readView = (): View => {
  try {
    return VIEWS.find((view) => view === localStorage.getItem(VIEW_KEY)) ?? 'board';
  } catch {
    return 'board';
  }
};

const isDay = (value: string | null): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

const TasksPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission, user } = useAuth();
  // Giving work out, and taking back what was raised by mistake, are a manager's acts; the server refuses them to
  // anybody else, so they are offered only where they would work.
  const canAssign = hasPermission('tasks:create');
  const canDelete = hasPermission('tasks:delete');
  // Bringing the organization's work in from a file; the demo has no server to check it.
  const canImport = hasPermission('org:update') && !isDemoMode();
  const { taskId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>(readView);
  const [form, setForm] = useState<Partial<TaskDraft> | null>(null);
  const [importing, setImporting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<WorkTask | null>(null);
  const [plans, setPlans] = useState<FiveSLayoutPlan[] | null>(null);
  const list = useTaskList(canAssign, user?.id);
  const { tasks, members, projects, unit } = list;
  const today = localDay();

  // ── What is shown ────────────────────────────────────────────────────────
  // Somebody who gives work out opens on everybody's, anybody else on their own.
  const usual = canAssign || !user?.id ? 'everyone' : 'mine';
  const asked = params.get('show');
  const filter: BoardFilter = {
    who: params.get('who') ?? usual,
    show: asked === 'late' || asked === 'unassigned' ? asked : null,
    projectId: params.get('project') ?? '',
  };
  const changeFilter = (change: Partial<BoardFilter>) => {
    const next = { ...filter, ...change };
    setParams(
      (current) => {
        const put = (key: string, value: string | null) => (value ? current.set(key, value) : current.delete(key));
        put('who', next.who === usual ? null : next.who);
        put('show', next.show);
        put('project', next.projectId);
        return current;
      },
      { replace: true },
    );
  };
  const scope = useMemo(() => inScope(tasks, filter, user?.id, unit), [tasks, filter.who, filter.projectId, user?.id, unit]);
  const shown = useMemo(() => shownBy(scope, filter.show, today), [scope, filter.show, today]);
  const late = scope.filter((task) => isLate(task, today)).length;
  const open = scope.filter(isOpen).length;
  // Whose work can be chosen: nothing to choose for somebody who is only ever sent their own.
  const seesOthers = canAssign || tasks.some((task) => task.assigneeId !== user?.id);
  const whos = seesOthers ? (['everyone', ...(unit.size ? ['unit' as const] : []), ...(user?.id ? ['mine' as const] : [])] as const) : [];

  const nameOf = (userId?: string) => {
    if (!userId) return null;
    const member = members.find((candidate) => candidate.id === userId);
    return member ? memberName(member) : userId;
  };
  const projectName = (projectId?: string) => projects.find((project) => project.id === projectId)?.name;
  const priorityLabel = (task: WorkTask) =>
    TASK_PRIORITIES.some((priority) => priority === task.priority) ? t(`tasks.priorities.${task.priority}`) : task.priority;

  const chooseView = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // A private window keeps no preference; the view still changes.
    }
  };

  // ── The open task ────────────────────────────────────────────────────────
  const openTask = tasks.find((task) => task.id === taskId);
  const search = params.toString() ? `?${params}` : '';
  const closeTask = () => navigate({ pathname: '/tasks', search });
  // The area a finding is about is on the floor plans, which are large: read when a task that names one is opened.
  const needsPlans = Boolean(openTask?.sourceId?.startsWith('due-') || openTask?.sourceType === 'audit_run' || openTask?.sourceType === 'five_s_red_tag');
  useEffect(() => {
    if (needsPlans && !plans) fiveSLayoutService.getPlans().then(setPlans, () => setPlans([]));
  }, [needsPlans, plans]);

  // ── New work ─────────────────────────────────────────────────────────────
  // Filed under what the board is narrowed to: that project, that person.
  const startNew = (dueDate = '') =>
    setForm({
      dueDate,
      projectId: filter.projectId,
      assigneeId: filter.who === 'mine' ? (user?.id ?? '') : ['everyone', 'unit'].includes(filter.who) ? '' : filter.who,
    });
  // "Add a task" in the search and a day pressed on "My calendar" open the form, which is then taken out of the
  // address so that a reload does not open it again.
  const due = params.get('due');
  const wantsNew = canAssign && (params.get('new') === '1' || isDay(due));
  useEffect(() => {
    if (!wantsNew) return;
    startNew(isDay(due) ? due : '');
    setParams(
      (current) => {
        current.delete('new');
        current.delete('due');
        return current;
      },
      { replace: true },
    );
    // Only when the address asks for it.
  }, [wantsNew]);

  const card = (task: WorkTask) => {
    const owner = members.find((member) => member.id === task.assigneeId);
    return (
      <TaskCard
        key={task.id}
        task={task}
        today={today}
        projectName={projectName(task.projectId)}
        owner={task.assigneeId ? { name: nameOf(task.assigneeId)!, short: owner?.firstName || nameOf(task.assigneeId)! } : undefined}
        open={task.id === taskId}
        search={search}
      />
    );
  };

  // What was just added heads its column, however far off its day is.
  const newest = (task: WorkTask) => (list.made.includes(task.id) ? list.made.indexOf(task.id) : Infinity);
  const board = (
    <div className="flex flex-col gap-3 lg:flex-row">
      {TASK_COLUMNS.map(({ key, labelKey }) => {
        const inColumn = shown.filter((task) => task.status === key);
        const aside = key === 'done' || key === 'backlog';
        // Neither is ever late or waiting for somebody, and an empty backlog is nothing to look at.
        if ((aside && filter.show) || (key === 'backlog' && !inColumn.length)) return null;
        return (
          <TaskColumn
            key={key}
            status={key}
            label={t(labelKey)}
            foldedLabel={key === 'done' ? t('tasks.doneLately', { count: finishedThisWeek(inColumn).length }) : key === 'backlog' ? t(labelKey) : undefined}
            tasks={inColumn.sort(key === 'done' ? byFinished : (a, b) => (newest(a) === newest(b) ? bySoonest(a, b) : newest(a) - newest(b)))}
            openId={taskId}
            card={card}
            onDrop={(id) => {
              const dropped = tasks.find((task) => task.id === id);
              if (dropped) void list.move(dropped, key);
            }}
          />
        );
      })}
    </div>
  );

  const narrowed = Boolean(filter.show || filter.projectId || filter.who !== usual);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="page-title">{t('tasks.title')}</h1>
          {!list.loading && (
            <p className="mt-1 text-[15px] text-gray-600 dark:text-gray-400">
              {late ? t('tasks.summary', { open, late }) : t('tasks.summaryOnTime', { open })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <ViewSwitch
            label={t('tasks.view.label')}
            views={VIEWS.map((key) => ({ key, label: t(`tasks.view.${key}`) }))}
            value={view}
            onChange={chooseView}
          />
          {canImport && (
            <Button icon={Upload} type="button" size="touch" variant="secondary" onClick={() => setImporting(true)}>
              {t('taskImport.open')}
            </Button>
          )}
          {canAssign && (
            <Button icon={Plus} type="button" size="touch" onClick={() => {
              // An error left from something else is not this form's.
              list.clearError();
              startNew();
            }}>
              {t('tasks.addTask')}
            </Button>
          )}
        </div>
      </div>

      <TaskFilters
        filter={filter}
        onChange={changeFilter}
        whos={[...whos]}
        members={canAssign ? members : []}
        projects={projects}
        late={late}
        unassigned={canAssign ? shownBy(scope, 'unassigned', today).length : undefined}
      />

      {list.notice && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-[15px] text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
          <span>{list.notice}</span>
          <button type="button" className="font-medium underline" onClick={list.clearNotice}>
            {t('common.close')}
          </button>
        </div>
      )}
      {list.error && !form && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          {list.error}
          {list.overLimit && (
            <button type="button" className="ml-3 font-medium underline" onClick={() => void list.askAdministrator()}>
              {t('tasks.askAdmin')}
            </button>
          )}
        </div>
      )}
      {taskId && !openTask && !list.loading && !list.error && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[15px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
          {t('tasks.missing')}
        </div>
      )}

      {list.loading ? (
        <Card loading>
          <div />
        </Card>
      ) : tasks.length === 0 ? (
        <Card>
          <p className="text-[15px] text-gray-700 dark:text-gray-300">{t(canAssign ? 'tasks.empty' : 'tasks.emptyMine')}</p>
        </Card>
      ) : (
        <div className="flex items-start gap-[18px]">
          <div className="min-w-0 flex-1">
            {!shown.length && narrowed ? (
              <Card>
                <p className="text-[15px] text-gray-700 dark:text-gray-300">
                  {t('tasks.noneShown')}{' '}
                  <button
                    type="button"
                    className="font-medium text-blue-700 hover:underline dark:text-blue-300"
                    onClick={() => changeFilter({ who: usual, show: null, projectId: '' })}
                  >
                    {t('tasks.everything')}
                  </button>
                </p>
              </Card>
            ) : view === 'board' ? (
              board
            ) : view === 'list' ? (
              <TaskTable
                tasks={shown}
                today={today}
                openId={taskId}
                search={search}
                nameOf={nameOf}
                projectName={projectName}
                priorityLabel={priorityLabel}
                onToggleDone={(task) => void list.move(task, task.status === 'done' ? 'todo' : 'done')}
              />
            ) : (
              <TaskMonth tasks={shown} today={today} openId={taskId} search={search} onAdd={canAssign ? startNew : undefined} />
            )}
          </div>

          {openTask && (
            <TaskPanel
              taskId={openTask.id}
              title={raisedTitle(openTask, t)}
              badge={openTask.sourceType ? t(`tasks.source.${openTask.sourceType}`) : undefined}
              onClose={closeTask}
            >
              <TaskDetails
                task={openTask}
                today={today}
                members={members}
                currentUserId={user?.id}
                canAssign={canAssign}
                canDelete={canDelete}
                canReview={hasPermission('deliverables:review')}
                projectName={projectName(openTask.projectId)}
                priorityLabel={priorityLabel(openTask)}
                plans={plans ?? []}
                onMove={(status) => void list.move(openTask, status)}
                onHandIn={() => void list.handIn(openTask)}
                // null, which the type leaves out, is how the server is told to take a value off.
                onAssign={(assigneeId) => void list.update(openTask, { assigneeId: assigneeId as string | undefined }, t('tasks.assignFailed'))}
                onDue={(day) => void list.update(openTask, { dueDate: day as string | undefined }, t('tasks.dueFailed'))}
                onReviewStatus={(status) => list.reviewed(openTask, status)}
                onDelete={() => setPendingDelete(openTask)}
              />
            </TaskPanel>
          )}
        </div>
      )}

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={t('tasks.newTask')}>
        {list.error && (
          <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
            {list.error}
          </p>
        )}
        <NewTaskForm
          initial={form ?? {}}
          members={members}
          projects={projects}
          onSubmit={(draft) => {
            setForm(null);
            void list.create(draft).then((taken) => {
              // Not taken: what was typed comes back, unless other work was started meanwhile.
              if (!taken) setForm((current) => current ?? draft);
            });
          }}
          onCancel={() => setForm(null)}
        />
      </Modal>

      <Modal isOpen={importing} onClose={() => setImporting(false)} title={t('taskImport.title')}>
        <ImportTasks onDone={list.readAgain} />
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title={t('tasks.deleteTitle')}
        message={t('tasks.deleteMessage', { title: pendingDelete ? raisedTitle(pendingDelete, t) : '' })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => {
          const task = pendingDelete;
          setPendingDelete(null);
          if (!task) return;
          if (task.id === taskId) closeTask();
          void list.remove(task);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};

export default TasksPage;
