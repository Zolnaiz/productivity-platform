/**
 * The new-task form: what the work is, who it is for, which project, how
 * urgent, by when and how long it should take - with the people's load beside
 * the assignee for whoever may hand out work.
 *
 * Split out of pages/TasksPage, which keeps the draft, sends it and decides
 * what a load warning means for the submit button (`loadAcknowledged`: a
 * second press assigns anyway). Changing who it is for asks again, so the
 * form tells the page through `onAssigneeChange` rather than setting it alone.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Input from '../common/Input';
import Select from '../common/Select';
import AssigneeLoad from '../workload/AssigneeLoad';
import { LoadWarning } from '../workload/workload';
import { Project } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;

export const EMPTY_TASK_DRAFT = {
  title: '',
  description: '',
  assigneeId: '',
  projectId: '',
  priority: 'medium',
  dueDate: '',
  estimatedHours: '1',
};

export type TaskDraft = typeof EMPTY_TASK_DRAFT;

interface NewTaskFormProps {
  draft: TaskDraft;
  members: TeamUser[];
  projects: Project[];
  /** Whoever may hand out work sees each person's load before choosing. */
  canAssign: boolean;
  /** The load warning has been shown once: the submit button now assigns anyway. */
  loadAcknowledged: boolean;
  onChange: (change: Partial<TaskDraft>) => void;
  onAssigneeChange: (userId: string) => void;
  onWarnings: (warnings: LoadWarning[]) => void;
  onSubmit: (event: React.FormEvent) => void;
  onCancel: () => void;
}

const NewTaskForm: React.FC<NewTaskFormProps> = ({
  draft,
  members,
  projects,
  canAssign,
  loadAcknowledged,
  onChange,
  onAssigneeChange,
  onWarnings,
  onSubmit,
  onCancel,
}) => {
  const { t } = useTranslation();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Input
        label={t('tasks.taskTitle')}
        placeholder={t('tasks.taskTitle')}
        value={draft.title}
        onChange={(event) => onChange({ title: event.target.value })}
        required
      />
      <Input
        label={t('tasks.description')}
        value={draft.description}
        onChange={(event) => onChange({ description: event.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t('tasks.assignee')} value={draft.assigneeId} onChange={(event) => onAssigneeChange(event.target.value)}>
          <option value="">{t('tasks.nobodyYet')}</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {memberName(member)}
            </option>
          ))}
        </Select>
        <Select label={t('tasks.project')} value={draft.projectId} onChange={(event) => onChange({ projectId: event.target.value })}>
          <option value="">{t('tasks.noProject')}</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </Select>
        <Select label={t('tasks.priority')} value={draft.priority} onChange={(event) => onChange({ priority: event.target.value })}>
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {t(`tasks.priorities.${priority}`)}
            </option>
          ))}
        </Select>
        <Input
          label={t('tasks.dueDate')}
          type="date"
          value={draft.dueDate}
          onChange={(event) => onChange({ dueDate: event.target.value })}
        />
      </div>
      <Input
        label={t('tasks.estimatedHours')}
        type="number"
        min="0"
        step="0.5"
        value={draft.estimatedHours}
        onChange={(event) => onChange({ estimatedHours: event.target.value })}
      />
      {canAssign && (
        <AssigneeLoad
          members={members}
          nameOf={memberName}
          selectedId={draft.assigneeId}
          dueDate={draft.dueDate}
          estimatedHours={Number(draft.estimatedHours || 0)}
          onPick={onAssigneeChange}
          onWarnings={onWarnings}
        />
      )}
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="outline" type="button" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant={loadAcknowledged ? 'danger' : 'primary'}>
          {loadAcknowledged ? t('tasks.assignAnyway') : t('tasks.addTask')}
        </Button>
      </div>
    </form>
  );
};

export default NewTaskForm;
