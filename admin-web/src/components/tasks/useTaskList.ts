/**
 * The records behind the task board and every change made to them. A change shows at once and is taken back, with the
 * reason, when the server refuses it. TasksPage lays the result out; TaskDetails and NewTaskForm ask for the changes.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage, errorCodeOf } from '../../i18n/apiError';
import { deliverablesService, ReviewStatus } from '../../services/deliverables.service';
import { operationsService } from '../../services/operations.service';
import { orgService, PersonCard } from '../../services/org.service';
import { peopleService } from '../../services/people.service';
import { requestsService } from '../../services/requests.service';
import { Project, WorkTask } from '../../types/operations.types';
import { TeamUser } from '../../types/people.types';
import type { TaskDraft } from './NewTaskForm';

/** The server gave the work to nobody and asked the other department's manager instead (backend task-records.ts). */
const wasAskedFor = (saved: unknown) => Boolean((saved as { assignmentRequest?: unknown } | null)?.assignmentRequest);

export const useTaskList = (canAssign: boolean, me?: string) => {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [cards, setCards] = useState<PersonCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The new task refused because its person is over the limit: an administrator can be asked for it (M12). */
  const [overLimit, setOverLimit] = useState<TaskDraft | null>(null);
  /** Tasks made on this visit, newest first: they head their column, so what was just added is seen. */
  const [made, setMade] = useState<string[]>([]);
  /** Raised to read everything again, when many records changed at once (an import). */
  const [reading, setReading] = useState(0);

  useEffect(() => {
    let active = true;
    const read = <T,>(request: () => Promise<T>, use: (value: T) => void) =>
      Promise.resolve()
        .then(request)
        .then((value) => active && use(value));

    read(operationsService.getTasks, (loaded) => setTasks(loaded ?? []))
      .catch(() => active && setError(t('tasks.loadFailed')))
      .finally(() => active && setLoading(false));
    // Names, projects and departments are the page's labels, not its substance; without them the board still stands.
    read(peopleService.getMembers, (loaded) => setMembers((loaded ?? []).filter((member) => member.isActive !== false))).catch(() => undefined);
    read(operationsService.getProjects, (loaded) => setProjects(loaded ?? [])).catch(() => undefined);
    if (canAssign) read(orgService.cards, (loaded) => setCards(loaded ?? [])).catch(() => undefined);
    return () => {
      active = false;
    };
    // Once per visit: the words of a failure may be in the other language after a switch, the records do not change.
  }, [canAssign, reading]);

  /** Everybody in my own department, me included; empty when nobody has said which one is mine. */
  const unit = useMemo(() => {
    const mine = cards.find((card) => card.userId === me)?.department?.id;
    return new Set(mine ? cards.filter((card) => card.department?.id === mine).map((card) => card.userId) : []);
  }, [cards, me]);

  const change = useCallback(
    (id: string, changes: Partial<WorkTask>) => setTasks((current) => current.map((task) => (task.id === id ? { ...task, ...changes } : task))),
    [],
  );

  /** False when the server did not take it and there is nothing else to offer: the form then comes back as it was typed. */
  const create = async (fields: TaskDraft): Promise<boolean> => {
    setError(null);
    const id = `local-${Date.now()}`;
    const placeholder: WorkTask = {
      id,
      title: fields.title.trim(),
      description: fields.description.trim() || undefined,
      status: 'todo',
      priority: fields.priority,
      assigneeId: fields.assigneeId || undefined,
      projectId: fields.projectId || undefined,
      dueDate: fields.dueDate || undefined,
      estimatedHours: Number(fields.estimatedHours || 0),
      actualHours: 0,
    };
    setTasks((current) => [placeholder, ...current]);
    setMade((current) => [id, ...current]);

    try {
      const saved = await operationsService.createTask(placeholder);
      // The server's copy takes the placeholder's place: a change sent under the local id would name no task.
      change(id, saved);
      setMade((current) => current.map((one) => (one === id ? saved.id : one)));
      if (wasAskedFor(saved)) setNotice(t('tasks.requestSent'));
      return true;
    } catch (createError) {
      setTasks((current) => current.filter((task) => task.id !== id));
      if (errorCodeOf(createError) === 'ASSIGNMENT_OVER_LIMIT') {
        setError(apiErrorMessage(createError, t));
        setOverLimit(fields);
        return true;
      }
      setError(`${t('tasks.saveFailed')} ${apiErrorMessage(createError, t)}`);
      return false;
    }
  };

  /** Past the limit: the task is made with nobody on it, and an administrator is asked to give it (M1, M12). */
  const askAdministrator = async () => {
    if (!overLimit) return;
    const { assigneeId, ...fields } = overLimit;
    setOverLimit(null);
    setError(null);
    try {
      const saved = await operationsService.createTask({
        ...fields,
        title: fields.title.trim(),
        estimatedHours: Number(fields.estimatedHours || 0),
        status: 'todo',
      });
      setTasks((current) => [saved, ...current]);
      setMade((current) => [saved.id, ...current]);
      await requestsService.askOverLimit(saved.id, assigneeId);
      setNotice(t('tasks.requestSent'));
    } catch (askError) {
      setError(apiErrorMessage(askError, t));
    }
  };

  /** `failure` is what the reader is told when the server gives no reason they can act on. */
  const update = async (task: WorkTask, changes: Partial<WorkTask>, failure: string) => {
    setError(null);
    change(task.id, changes);
    try {
      const saved = await operationsService.updateTask(task.id, changes);
      if (saved) change(task.id, saved);
      if (wasAskedFor(saved)) setNotice(t('tasks.requestSent'));
    } catch (updateError) {
      setTasks((current) => current.map((item) => (item.id === task.id ? task : item)));
      const code = errorCodeOf(updateError);
      setError(
        code === 'ASSIGNMENT_OVER_LIMIT' || code === 'APPROVAL_REQUIRED'
          ? apiErrorMessage(updateError, t)
          : code === 'DELIVERABLE_LOCKED'
            ? t('tasks.assignUnderReview')
            : failure,
      );
    }
  };

  const move = (task: WorkTask, status: WorkTask['status']) =>
    task.status === status ? Promise.resolve() : update(task, { status }, t('tasks.statusFailed'));

  /** What the documents section did, shown on the card; an approval also finishes the task on the server. */
  const reviewed = (task: WorkTask, status: ReviewStatus) =>
    change(task.id, { reviewStatus: status === 'none' ? null : status, ...(status === 'approved' ? { status: 'done' as const } : {}) });

  /** The finished work goes to whoever checks it, and its documents that wait go with it. */
  const handIn = async (task: WorkTask) => {
    setError(null);
    try {
      const { review, files } = await deliverablesService.list(task.id);
      if (files.length && (review.status === 'none' || review.status === 'returned')) {
        reviewed(task, (await deliverablesService.submit(task.id)).review.status);
      }
    } catch (sendError) {
      setError(apiErrorMessage(sendError, t));
      return;
    }
    await move(task, 'review');
  };

  const remove = async (task: WorkTask) => {
    setError(null);
    setTasks((current) => current.filter((item) => item.id !== task.id));
    try {
      await operationsService.deleteTask(task.id);
    } catch {
      // Back on the board: it was not taken off the server.
      setTasks((current) => [task, ...current]);
      setError(t('tasks.deleteFailed'));
    }
  };

  return {
    tasks, members, projects, unit, made, loading,
    error, notice, overLimit: Boolean(overLimit),
    clearNotice: () => setNotice(null),
    clearError: () => setError(null),
    readAgain: () => setReading((count) => count + 1),
    create, askAdministrator, update, move, handIn, reviewed, remove,
  };
};
