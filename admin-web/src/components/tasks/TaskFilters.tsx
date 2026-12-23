/**
 * What the board is narrowed to, as a row of pills: whose work, whether only the late or the unclaimed, which project.
 * The page keeps the choice in its address (TasksPage); on a phone the row scrolls sideways instead of stacking up.
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Project } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';
import { BoardFilter } from './board';

const pill = (chosen: boolean) =>
  `min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
    chosen
      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-200'
      : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'
  }`;

/** A choice among many, drawn as one more pill. */
const PillSelect: React.FC<{ label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }> = ({ label, value, onChange, children }) => (
  <span className="relative inline-flex shrink-0 items-center">
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className={`${pill(Boolean(value))} max-w-[240px] appearance-none truncate pr-9`}>
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-gray-600 dark:text-gray-400" aria-hidden="true" />
  </span>
);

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
    <div role="group" aria-label={t('tasks.filter.label')} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {whos.map((who) => (
        <button key={who} type="button" aria-pressed={filter.who === who} className={pill(filter.who === who)} onClick={() => onChange({ who })}>
          {t(`tasks.filter.${who}`)}
        </button>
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
      <button type="button" aria-pressed={filter.show === 'late'} className={pill(filter.show === 'late')} onClick={() => toggle('late')}>
        {t('tasks.filter.late', { count: late })}
      </button>
      {unassigned !== undefined && (
        <button type="button" aria-pressed={filter.show === 'unassigned'} className={pill(filter.show === 'unassigned')} onClick={() => toggle('unassigned')}>
          {t('tasks.filter.unassigned', { count: unassigned })}
        </button>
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
    </div>
  );
};

export default TaskFilters;
