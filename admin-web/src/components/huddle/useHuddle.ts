/**
 * The morning meeting's records, for the meeting's page (pages/HuddlePage.tsx) and the screen on the wall
 * (pages/WallPage.tsx): read when opened and again every two minutes while somebody can see them, and counted for one
 * department or for everybody (huddle.ts).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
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

  const today = localDay();

  const load = useCallback(() => {
    // Each part stands on its own: a board missing the ideas still runs the huddle.
    const settle = <T,>(request: () => Promise<T>, set: (value: T) => void) =>
      Promise.resolve().then(request).then(set).catch(() => undefined);
    return Promise.all([
      settle(() => operationsService.getTasks(), (value) => setTasks(value ?? [])),
      settle(() => fiveSLayoutService.getPlans(), (value) => setPlans(value ?? [])),
      settle(() => operationsService.getAuditRuns(), (value) => setAuditRuns(value ?? [])),
      settle(() => ideaService.getIdeas(), (value) => setIdeas(value ?? [])),
      hasPermission('checkins:team')
        ? settle(() => checkinService.getTeam(mondayOf(localDay())), (value) => setCheckins(value ?? []))
        : Promise.resolve(),
    ]).then(() => setReadAt(new Date()));
  }, [hasPermission]);

  useEffect(() => {
    void load();
    peopleService.getMembers().then((value) => setMembers(value ?? [])).catch(() => undefined);
    peopleService.getDepartments().then((value) => setDepartments(value ?? [])).catch(() => undefined);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, HUDDLE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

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
        members: hasPermission('checkins:team') ? members : null,
        people,
        departmentId: departmentId || null,
      }),
    [today, tasks, plans, auditRuns, checkins, ideas, members, hasPermission, people, departmentId],
  );

  return { figures, tasks, plans, members, departments, people, today, readAt, load };
};
