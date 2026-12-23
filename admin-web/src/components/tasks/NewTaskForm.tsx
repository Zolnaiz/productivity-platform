/**
 * The new-task form: what the work is, who it is for, which project, how
 * urgent, by when and how long it should take - with the people's load beside
 * the assignee for whoever may hand out work.
 *
 * TasksPage opens it in a dialog, with the person, project and day the board
 * is narrowed to filled in, and sends what it answers. A warning about the
 * person's load takes a second press: the warning is advice, the manager
 * decides; choosing somebody else asks again.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Input from '../common/Input';
import Select from '../common/Select';
import AssigneeLoad from '../workload/AssigneeLoad';
import { LoadWarning } from '../workload/workload';
import { Project } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;

const EMPTY_DRAFT = {
  title: '',
  description: '',
  assigneeId: '',
  projectId: '',
  priority: 'medium',
  dueDate: '',
  estimatedHours: '1',
};

export type TaskDraft = typeof EMPTY_DRAFT;

interface NewTaskFormProps {
  /** What is already known about the work. */
  initial: Partial<TaskDraft>;
  members: TeamUser[];
  projects: Project[];
  onSubmit: (draft: TaskDraft) => void;
  onCancel: () => void;
}

const NewTaskForm: React.FC<NewTaskFormProps> = ({ initial, members, projects, onSubmit, onCancel }) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<TaskDraft>({ ...EMPTY_DRAFT, ...initial });
  const [warnings, setWarnings] = useState<LoadWarning[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);

  const change = (fields: Partial<TaskDraft>) => setDraft((current) => ({ ...current, ...fields }));
  const giveTo = (assigneeId: string) => {
    setAcknowledged(false);
    change({ assigneeId });
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.title.trim()) return;
    if (draft.assigneeId && warnings.length && !acknowledged) {
      setAcknowledged(true);
      return;
    }
    onSubmit(draft);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Input
        label={t('tasks.taskTitle')}
        placeholder={t('tasks.taskTitle')}
        value={draft.title}
        onChange={(event) => change({ title: event.target.value })}
        data-autofocus
        required
      />
      <Input label={t('tasks.description')} value={draft.description} onChange={(event) => change({ description: event.target.value })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t('tasks.assignee')} value={draft.assigneeId} onChange={(event) => giveTo(event.target.value)}>
          <option value="">{t('tasks.nobodyYet')}</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {memberName(member)}
            </option>
          ))}
        </Select>
        <Select label={t('tasks.project')} value={draft.projectId} onChange={(event) => change({ projectId: event.target.value })}>
          <option value="">{t('tasks.noProject')}</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </Select>
        <Select label={t('tasks.priority')} value={draft.priority} onChange={(event) => change({ priority: event.target.value })}>
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {t(`tasks.priorities.${priority}`)}
            </option>
          ))}
        </Select>
        <Input label={t('tasks.dueDate')} type="date" value={draft.dueDate} onChange={(event) => change({ dueDate: event.target.value })} />
      </div>
      <Input
        label={t('tasks.estimatedHours')}
        type="number"
        min="0"
        step="0.5"
        value={draft.estimatedHours}
        onChange={(event) => change({ estimatedHours: event.target.value })}
      />
      <AssigneeLoad
        members={members}
        nameOf={memberName}
        selectedId={draft.assigneeId}
        dueDate={draft.dueDate}
        estimatedHours={Number(draft.estimatedHours || 0)}
        onPick={giveTo}
        onWarnings={setWarnings}
      />
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="outline" type="button" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant={acknowledged ? 'danger' : 'primary'}>
          {acknowledged ? t('tasks.assignAnyway') : t('tasks.addTask')}
        </Button>
      </div>
    </form>
  );
};

export default NewTaskForm;
