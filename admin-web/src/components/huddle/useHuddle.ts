/**
 * The morning meeting's records, for the meeting's page (pages/HuddlePage.tsx) and the screen on the wall
 * (pages/WallPage.tsx): read when opened and again every two minutes while somebody can see them, and counted for one
 * department or for everybody (huddle.ts).
 *
 * `known` holds the lists that have been read at least once: a figure standing on any other is drawn as a dash, never
 * as "0 late". `stale` means the last read missed something, so the page says its figures may be older.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { errorCodeOf } from '../../i18n/apiError';
import { checkinService, mondayOf, WeeklyCheckin } from '../../services/checkin.service';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import { ideaService } from '../../services/idea.service';
import { operationsService } from '../../services/operations.service';
import { peopleService } from '../../services/people.service';
import type { FiveSLayoutPlan } from '../../types/fiveS.types';
import type { Idea } from '../../types/idea.types';
import type { AuditRun, WorkTask } from '../../types/operations.types';
import type { Department, TeamUser } from '../../types/people.types';
import { localDay } from '../../utils/localDay';
import { huddleFigures } from './huddle';

/** How often the screen on the wall reads the figures again. */
export const HUDDLE_REFRESH_MS = 2 * 60 * 1000;

export type HuddleList = 'tasks' | 'plans' | 'auditRuns' | 'ideas' | 'checkins' | 'members' | 'departments';

const yesterdayOf = (today: string) => {
  const [year, month, date] = today.split('-').map(Number);
  return localDay(new Date(year, month - 1, date - 1));
};

export const useHuddle = (departmentId: string) => {
  const { hasPermission } = useAuth();
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [plans, setPlans] = useState<FiveSLayoutPlan[]>([]);
  const [auditRuns, setAuditRuns] = useState<AuditRun[]>([]);
  const [checkins, setCheckins] = useState<WeeklyCheckin[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [readAt, setReadAt] = useState<Date | null>(null);
  const [read, setRead] = useState<ReadonlySet<HuddleList>>(new Set());
  const [stale, setStale] = useState(false);
  /** The lists of names, read once: asked for again only until they come. */
  const named = useRef(new Set<HuddleList>());

  const today = localDay();

  const load = useCallback(() => {
    // Each part stands on its own: a board missing the ideas still runs the huddle.
    const settle = <T,>(list: HuddleList, request: () => Promise<T>, set: (value: T) => void) =>
      Promise.resolve()
        .then(request)
        .then((value) => {
          set(value);
          setRead((current) => (current.has(list) ? current : new Set(current).add(list)));
          return true;
        })
        // Refused to this person for good, not missed: what stands on it stays a dash, without a warning every time.
        .catch((failure) => errorCodeOf(failure) === 'ACCESS_DENIED');
    const names = <T,>(list: HuddleList, request: () => Promise<T>, set: (value: T) => void) =>
      named.current.has(list)
        ? []
        : [
            settle(list, request, (value) => {
              named.current.add(list);
              set(value);
            }),
          ];
    return Promise.all([
      settle('tasks', () => operationsService.getTasks(), (value) => setTasks(value ?? [])),
      settle('plans', () => fiveSLayoutService.getPlans(), (value) => setPlans(value ?? [])),
      settle('auditRuns', () => operationsService.getAuditRuns(), (value) => setAuditRuns(value ?? [])),
      settle('ideas', () => ideaService.getIdeas(), (value) => setIdeas(value ?? [])),
      ...(hasPermission('checkins:team')
        ? [settle('checkins', () => checkinService.getTeam(mondayOf(localDay())), (value) => setCheckins(value ?? []))]
        : []),
      ...names('members', () => peopleService.getMembers(), (value) => setMembers(value ?? [])),
      ...names('departments', () => peopleService.getDepartments(), (value) => setDepartments(value ?? [])),
    ]).then((came) => {
      setStale(came.includes(false));
      // The time beside the figures is when some of them last came, not when they were last asked for.
      if (came.includes(true)) setReadAt(new Date());
    });
  }, [hasPermission]);

  useEffect(() => {
    void load();

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, HUDDLE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  // Whose task belongs to a department is read off the people: without them its figures are not known either.
  const known = useMemo(() => {
    if (!departmentId || read.has('members')) return read;
    const without = new Set(read);
    without.delete('tasks');
    return without;
  }, [read, departmentId]);

  const people = useMemo(
    () => (departmentId ? new Set(members.filter((member) => member.departmentId === departmentId).map((member) => member.id)) : null),
    [departmentId, members],
  );

  const figures = useMemo(
    () =>
      huddleFigures({
        today,
        yesterday: yesterdayOf(today),
        tasks,
        plans,
        auditRuns,
        checkins,
        ideas,
        // Until the check-ins are read, nobody is reported as not having written theirs.
        members: known.has('checkins') ? members : null,
        people,
        departmentId: departmentId || null,
      }),
    [today, tasks, plans, auditRuns, checkins, ideas, members, known, people, departmentId],
  );

  return { figures, tasks, plans, members, departments, people, today, readAt, known, stale, load };
};
