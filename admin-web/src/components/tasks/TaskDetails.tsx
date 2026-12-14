/**
 * Everything about one task in one place: what it is, whose it is, where it
 * stands, who has read the notice, its checklist and its documents.
 *
 * TasksPage owns the task list and saves every change; this panel only shows
 * one task and reports what the person asked for (onMove, onAssign,
 * onReviewStatus, onDelete). The receipts, checklist and documents load their
 * own data through their components.
 */
import React from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { raisedDescription, raisedTitle } from '../common/raisedText';
import Select from '../common/Select';
import TaskDeliverables from '../deliverables/TaskDeliverables';
import TaskChecklist from '../projects/TaskChecklist';
import TaskReceipts from '../notifications/TaskReceipts';
import { ReviewStatus } from '../../services/deliverables.service';
import { WorkTask } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';

/** The board's columns, in order: also the statuses a task can be moved to. */
export const TASK_COLUMNS: Array<{ key: WorkTask['status']; labelKey: string }> = [
  { key: 'backlog', labelKey: 'tasks.status.backlog' },
  { key: 'todo', labelKey: 'tasks.status.todo' },
  { key: 'in_progress', labelKey: 'tasks.status.inProgress' },
  { key: 'review', labelKey: 'tasks.status.review' },
  { key: 'done', labelKey: 'tasks.status.done' },
];

interface TaskDetailsProps {
  task: WorkTask;
  members: TeamUser[];
  currentUserId?: string;
  /** tasks:create - gives out work, so sees receipts and may change the assignee. */
  canAssign: boolean;
  canDelete: boolean;
  /** deliverables:review - approves or returns documents. */
  canReview: boolean;
  projectName: string | undefined;
  priorityLabel: string;
  /** The due day as the board shows it (marked when late). */
  dueLabel: React.ReactNode;
  onMove: (status: WorkTask['status']) => void;
  /** null takes the work off whoever had it. */
  onAssign: (assigneeId: string | null) => void;
  onReviewStatus: (reviewStatus: ReviewStatus) => void;
  onDelete: () => void;
}

const TaskDetails: React.FC<TaskDetailsProps> = ({
  task,
  members,
  currentUserId,
  canAssign,
  canDelete,
  canReview,
  projectName,
  priorityLabel,
  dueLabel,
  onMove,
  onAssign,
  onReviewStatus,
  onDelete,
}) => {
  const { t } = useTranslation();
  const title = raisedTitle(task, t);
  const description = raisedDescription(task, t);
  const memberById = (userId: string) => members.find((candidate) => candidate.id === userId);
  // While its documents wait for review the server keeps the task with its
  // author (DELIVERABLE_LOCKED), so the choice is not offered.
  const underReview = task.reviewStatus === 'submitted';

  return (
    <div className="space-y-4" data-testid="task-details">
      {task.sourceType && (
        <div className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {t(`tasks.source.${task.sourceType}`)}
        </div>
      )}
      {description && <p className="whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{description}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t('tasks.statusHeader')}
          aria-label={t('tasks.statusFor', { title })}
          value={task.status}
          onChange={(event) => onMove(event.target.value as WorkTask['status'])}
        >
          {TASK_COLUMNS.map((option) => (
            <option key={option.key} value={option.key}>
              {t(option.labelKey)}
            </option>
          ))}
        </Select>
        {canAssign && (
          <div>
            <Select
              label={t('tasks.assignee')}
              aria-label={t('tasks.assigneeFor', { title })}
              value={task.assigneeId ?? ''}
              disabled={underReview}
              // null, not undefined: an absent field changes nothing on the
              // server, so taking the work off somebody needs an explicit null.
              onChange={(event) => onAssign(event.target.value || null)}
            >
              <option value="">{t('tasks.nobodyYet')}</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {memberName(member)}
                </option>
              ))}
            </Select>
            {underReview && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('tasks.assignUnderReview')}</p>}
          </div>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-gray-500 dark:text-gray-400">{t('tasks.project')}</dt>
          <dd className="text-gray-900 dark:text-white">{projectName ?? '-'}</dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-gray-400">{t('tasks.priority')}</dt>
          <dd className="text-gray-900 dark:text-white">{priorityLabel}</dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-gray-400">{t('tasks.dueDate')}</dt>
          <dd className="text-gray-900 dark:text-white">{dueLabel}</dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-gray-400">{t('tasks.estimatedHours')}</dt>
          <dd className="text-gray-900 dark:text-white">
            {t('tasks.hoursOf', { actual: task.actualHours || 0, estimated: task.estimatedHours || 0 })}
          </dd>
        </div>
      </dl>
      {/* Whether the person given the work has read the notice (§2), for whoever gives out work. */}
      {canAssign && (
        <TaskReceipts
          key={`receipts-${task.id}`}
          taskId={task.id}
          nameOf={(userId) => {
            const member = memberById(userId);
            return member ? memberName(member) : t('weekly.someone');
          }}
        />
      )}
      {/* The step's checklist (PLAN_V2 M2): its own lines, ticked by whoever does the work. */}
      <TaskChecklist
        key={`checklist-${task.id}`}
        taskId={task.id}
        canEdit={canAssign || task.assigneeId === currentUserId}
        nameOf={(userId) => {
          const member = memberById(userId);
          return member ? memberName(member) : undefined;
        }}
      />
      <TaskDeliverables
        key={task.id}
        taskId={task.id}
        assigneeId={task.assigneeId}
        currentUserId={currentUserId}
        canReview={canReview}
        canManage={canAssign}
        onStatusChange={onReviewStatus}
      />
      {canDelete && (
        <div className="border-t border-gray-200 pt-4 dark:border-gray-700">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-sm text-red-700 hover:underline dark:text-red-400"
            aria-label={t('tasks.deleteFor', { title })}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t('common.delete')}
          </button>
        </div>
      )}
    </div>
  );
};

export default TaskDetails;
