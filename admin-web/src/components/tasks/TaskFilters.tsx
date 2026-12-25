/**
 * What the board is narrowed to, as a row of pills: whose work, whether only the late or the unclaimed, which project.
 * The page keeps the choice in its address (TasksPage).
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pill, PillRow, PillSelect } from '../common/Pills';
import { Project } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';
import { BoardFilter } from './board';

interface TaskFiltersProps {
  filter: BoardFilter;
  onChange: (change: Partial<BoardFilter>) => void;
  /** Whose work can be chosen: everybody's only for somebody who sees more than their own. */
  whos: Array<'everyone' | 'unit' | 'mine'>;
  members: TeamUser[];
  projects: Project[];
  late: number;
  /** Left out where work with nobody on it is not this person's to see. */
  unassigned?: number;
}

const TaskFilters: React.FC<TaskFiltersProps> = ({ filter, onChange, whos, members, projects, late, unassigned }) => {
  const { t } = useTranslation();
  const person = ['everyone', 'unit', 'mine'].includes(filter.who) ? '' : filter.who;
  const toggle = (show: 'late' | 'unassigned') => onChange({ show: filter.show === show ? null : show });

  return (
    <PillRow label={t('tasks.filter.label')}>
      {whos.map((who) => (
        <Pill key={who} chosen={filter.who === who} onClick={() => onChange({ who })}>
          {t(`tasks.filter.${who}`)}
        </Pill>
      ))}
      {members.length > 0 && (
        <PillSelect label={t('tasks.filter.person')} value={person} onChange={(who) => onChange({ who: who || 'everyone' })}>
          <option value="">{t('tasks.filter.anyPerson')}</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {memberName(member)}
            </option>
          ))}
        </PillSelect>
      )}
      <span className="mx-1 my-2 w-px shrink-0 bg-gray-300 dark:bg-gray-600" aria-hidden="true" />
      <Pill chosen={filter.show === 'late'} onClick={() => toggle('late')}>
        {t('tasks.filter.late', { count: late })}
      </Pill>
      {unassigned !== undefined && (
        <Pill chosen={filter.show === 'unassigned'} onClick={() => toggle('unassigned')}>
          {t('tasks.filter.unassigned', { count: unassigned })}
        </Pill>
      )}
      {projects.length > 0 && (
        <PillSelect label={t('tasks.project')} value={filter.projectId} onChange={(projectId) => onChange({ projectId })}>
          <option value="">{t('tasks.filter.anyProject')}</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </PillSelect>
      )}
    </PillRow>
  );
};

export default TaskFilters;
