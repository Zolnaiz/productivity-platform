/**
 * Everything the home page's widgets stand on, asked for once and shared between them: my tasks, areas and recorded
 * hours for everybody, and - for whoever runs other people's work - the team's load and what waits for a decision.
 *
 * Each list is read on its own, so one the server refuses leaves out only what stands on it. A list that is not
 * there yet, or was refused, is undefined: a widget then says nothing rather than "0". Those that could not be read
 * are named in `failed`, so a list that stands on several says it is not whole (DecisionList, MyDayCard). Only what the person's
 * permissions allow is asked for (e2e/operator.spec.ts fails on a refused request).
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { errorCodeOf } from '../../i18n/apiError';
import { checkinService, mondayOf, WeeklyCheckin } from '../../services/checkin.service';
import { financeService } from '../../services/finance.service';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import { ideaService } from '../../services/idea.service';
import { operationsService } from '../../services/operations.service';
import { orgService, PersonCard } from '../../services/org.service';
import { peopleService } from '../../services/people.service';
import { ApprovalRequest, requestsService } from '../../services/requests.service';
import { MoveSuggestion, workloadService } from '../../services/workload.service';
import { ExpenseItem } from '../../types/finance.types';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { Idea } from '../../types/idea.types';
import { Project, TimeEntry, WorkLog, WorkTask } from '../../types/operations.types';
import { TeamUser } from '../../types/people.types';
import { localDay } from '../../utils/localDay';
import { PersonWorkload } from '../workload/workload';

interface HomeRecords {
  tasks: WorkTask[];
  projects: Project[];
  plans: FiveSLayoutPlan[];
  workLogs: WorkLog[];
  timeEntries: TimeEntry[];
  /** Everybody's card: where my unit and my weekly capacity are read. */
  cards: PersonCard[];
  /** This week's check-in of mine; null when it is not written. */
  checkin: WeeklyCheckin | null;
  // From here on: only for whoever runs other people's work.
  members: TeamUser[];
  team: PersonWorkload[];
  moves: MoveSuggestion[];
  requests: ApprovalRequest[];
  ideas: Idea[];
  expenses: ExpenseItem[];
}

export type HomeDay = Partial<HomeRecords>;
/** The lists that could not be read. */
export type HomeFailures = ReadonlySet<keyof HomeRecords>;

/** Puts a changed copy of one list in place; nothing happens while that list is not there. */
export type ChangeHome = <K extends keyof HomeRecords>(key: K, next: (current: HomeRecords[K]) => HomeRecords[K]) => void;

export const useHomeDay = (manager: boolean) => {
  const { user, hasPermission } = useAuth();
  const me = user?.id;
  const [day, setDay] = useState<HomeDay>({});
  /** Of my tasks, the one list the page cannot do without. */
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const [failed, setFailed] = useState<HomeFailures>(new Set());

  const read = useCallback(
    <K extends keyof HomeRecords>(key: K, request: () => Promise<HomeRecords[K]>) =>
      Promise.resolve()
        .then(request)
        .then(
          (value) => {
            setDay((current) => ({ ...current, [key]: value }));
            setFailed((current) => (current.has(key) ? new Set([...current].filter((each) => each !== key)) : current));
          },
          (failure) => {
            // Refused to this person for good is not a list that went missing.
            if (errorCodeOf(failure) !== 'ACCESS_DENIED') setFailed((current) => new Set(current).add(key));
            throw failure;
          },
        ),
    [],
  );

  const change = useCallback<ChangeHome>(
    (key, next) =>
      setDay((current) => {
        const value = current[key];
        return value === undefined ? current : { ...current, [key]: next(value) };
      }),
    [],
  );

  // A viewer keeps neither a work log nor a week of their own; asking would only be refused.
  const keepsLog = hasPermission('worklogs:read');
  const writesWeek = hasPermission('checkins:write');
  const canSeeLoad = manager && hasPermission('workload:read');
  const canReviewIdeas = manager && hasPermission('ideas:review');
  const canDecideExpenses = manager && hasPermission('expenses:update');

  /** The team's load and the moves it suggests, again after work changed hands. */
  const refreshTeam = useCallback(() => {
    if (!canSeeLoad) return;
    read('team', workloadService.team).catch(() => undefined);
    read('moves', workloadService.suggestions).catch(() => undefined);
  }, [canSeeLoad, read]);

  useEffect(() => {
    read('tasks', async () => (await operationsService.getTasks()) ?? []).then(
      () => setState('ready'),
      () => setState('failed'),
    );

    const quietly = (request: Promise<void>) => request.catch(() => undefined);
    quietly(read('projects', operationsService.getProjects));
    quietly(read('plans', fiveSLayoutService.getPlans));
    if (keepsLog) quietly(read('workLogs', operationsService.getWorkLogs));
    if (keepsLog) quietly(read('timeEntries', operationsService.getTimeEntries));
    quietly(read('cards', orgService.cards));
    if (writesWeek) quietly(read('checkin', () => checkinService.getMine(mondayOf(localDay()))));
    if (!manager) return;
    quietly(read('members', async () => (await peopleService.getMembers()).filter((member) => member.isActive !== false)));
    quietly(read('requests', async () => (await requestsService.list()).toMe.filter((request) => request.status === 'submitted')));
    if (canReviewIdeas) quietly(read('ideas', ideaService.getIdeas));
    if (canDecideExpenses) quietly(read('expenses', financeService.getExpenses));
    refreshTeam();
  }, [me, manager, canReviewIdeas, canDecideExpenses, keepsLog, writesWeek, read, refreshTeam]);

  /**
   * Gives a task to somebody. 'asked' when they work in another department: the server then keeps the task with
   * nobody on it and sends their manager a request (backend task-records.ts).
   */
  const assign = useCallback(
    async (taskId: string, userId: string): Promise<'given' | 'asked'> => {
      const saved = await operationsService.updateTask(taskId, { assigneeId: userId });
      change('tasks', (tasks) => tasks.map((task) => (task.id === taskId ? { ...task, ...saved } : task)));
      refreshTeam();
      return (saved as { assignmentRequest?: unknown })?.assignmentRequest ? 'asked' : 'given';
    },
    [change, refreshTeam],
  );

  return { day, failed, state, change, assign };
};
