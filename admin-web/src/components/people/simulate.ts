/**
 * "What if" on the organisation map (PLAN_V2 M13): moves drafted on the screen, applied to a copy of the map so the
 * colours of every building, floor and room can be read before anything is saved. Nothing here talks to the
 * server; OrganizationPage sends the drafted moves one by one (PATCH /org/people/:id) only when "Apply" is pressed.
 *
 * Counts and colours follow the server's rule (backend org-structure.ts statusOf), from each person's card.
 */
import { DepartmentNode, OrgTree, PersonCard, Place, PlaceStatus } from '../../services/org.service';

/** Where a person goes: a team (and so its department), or a department with no team. */
export interface DraftMove {
  teamId: string | null;
  departmentId: string | null;
}

export const statusOf = (counts: Place['counts']): PlaceStatus => {
  if (!counts.people) return 'calm';
  if (counts.over * 3 >= counts.people || counts.late * 2 >= counts.people) return 'strained';
  return counts.over || counts.late ? 'busy' : 'calm';
};

const place = (ids: string[], cards: Map<string, PersonCard>): Place => {
  const counts = { people: ids.length, over: 0, busy: 0, late: 0 };
  ids.forEach((id) => {
    const load = cards.get(id)?.workload;
    if (load?.pressure.level === 'over') counts.over += 1;
    if (load?.pressure.level === 'busy') counts.busy += 1;
    if ((load?.overdue ?? 0) > 0) counts.late += 1;
  });
  return { counts, status: statusOf(counts) };
};

/** The map as it would be after `moves`, with every count and colour worked out again. */
export const applyMoves = (tree: OrgTree, cardsList: PersonCard[], moves: Record<string, DraftMove>): OrgTree => {
  const cards = new Map(cardsList.map((card) => [card.userId, card]));
  const moved = new Set(Object.keys(moves));
  const departments = [...tree.branches.flatMap((branch) => branch.departments), ...tree.unbranched];
  const teamDepartment = new Map(departments.flatMap((d) => d.teams.map((team) => [team.id, d.id] as const)));

  const rebuild = (department: DepartmentNode): DepartmentNode => {
    const arriving = [...moved].filter((id) => {
      const move = moves[id];
      return (move.teamId ? teamDepartment.get(move.teamId) : move.departmentId) === department.id;
    });
    const teams = department.teams.map((team) => {
      const people = [...team.people.filter((id) => !moved.has(id)), ...arriving.filter((id) => moves[id].teamId === team.id)];
      return { ...team, people, ...place(people, cards) };
    });
    const noTeam = [...department.noTeam.filter((id) => !moved.has(id)), ...arriving.filter((id) => !moves[id].teamId)];
    const everyone = [...teams.flatMap((team) => team.people), ...noTeam];
    return { ...department, teams, noTeam, ...place(everyone, cards) };
  };

  const branches = tree.branches.map((branch) => {
    const floors = branch.departments.map(rebuild);
    return { ...branch, departments: floors, ...place(floors.flatMap((f) => [...f.noTeam, ...f.teams.flatMap((t) => t.people)]), cards) };
  });
  const noDepartment = [
    ...tree.noDepartment.filter((id) => !moved.has(id)),
    ...[...moved].filter((id) => !moves[id].teamId && !moves[id].departmentId),
  ];
  return { ...tree, branches, unbranched: tree.unbranched.map(rebuild), noDepartment };
};
