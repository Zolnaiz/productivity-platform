/**
 * An open task (TaskPanel): where it stands and the one next step, whose it is and by when, where it came from, what
 * is to be put right with the pictures before and after, its documents, and what people wrote about it.
 *
 * TasksPage holds the task and saves every change (useTaskList); this reports what the person asked for. The
 * checklist, pictures, documents, receipts and comments load their own records through their components.
 */
import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ReviewStatus } from '../../services/deliverables.service';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { WorkTask } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';
import Button from '../common/Button';
import { buttonClass } from '../common/buttonStyles';
import PhotoEvidence from '../common/PhotoEvidence';
import { raisedDescription, raisedTitle } from '../common/raisedText';
import TaskDeliverables from '../deliverables/TaskDeliverables';
import { zonePath } from '../fives/zoneLink';
import TaskReceipts from '../notifications/TaskReceipts';
import TaskChecklist from '../projects/TaskChecklist';
import { areasOf } from '../fives/areas';
import { checkedArea } from '../widgets/myDay';
import { dueDay, dueWords, isLate, isNewLine, originOf, photoRecordOf, TASK_COLUMNS } from './board';
import TaskComments from './TaskComments';

const field =
  'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 text-[15px] text-gray-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 disabled:bg-gray-100 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:[color-scheme:dark] dark:disabled:bg-gray-800';

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center gap-3 py-[7px]">
    <dt className="w-[104px] shrink-0 text-gray-600 dark:text-gray-400">{label}</dt>
    <dd className="min-w-0 flex-1 break-words text-gray-900 dark:text-white">{children}</dd>
  </div>
);

/**
 * The due day, saved once it is a whole date: while a year is typed the browser reports 0002, then 0020, and while a
 * part is being retyped it reports nothing at all, so an emptied date is saved only on leaving the field.
 */
const DueField: React.FC<{ label: string; value: string; onSave: (day: string | null) => void }> = ({ label, value, onSave }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      type="date"
      aria-label={label}
      value={draft}
      className={field}
      onChange={(event) => {
        const day = event.target.value;
        setDraft(day);
        if (day >= '2000' && day !== value) onSave(day);
      }}
      onBlur={() => {
        if (!draft && value) onSave(null);
      }}
    />
  );
};

interface TaskDetailsProps {
  task: WorkTask;
  today: string;
  members: TeamUser[];
  currentUserId?: string;
  /** tasks:create - gives out work: changes who has it and when it is due, and sees whether the notice was read. */
  canAssign: boolean;
  canDelete: boolean;
  /** deliverables:review - approves or returns documents. */
  canReview: boolean;
  projectName?: string;
  priorityLabel: string;
  /** The floor plans, for the area a task came from; empty until they are read. */
  plans: FiveSLayoutPlan[];
  onMove: (status: WorkTask['status']) => void;
  onHandIn: () => void;
  /** null takes the work off whoever had it. */
  onAssign: (assigneeId: string | null) => void;
  onDue: (day: string | null) => void;
  onReviewStatus: (reviewStatus: ReviewStatus) => void;
  onDelete: () => void;
}

const TaskDetails: React.FC<TaskDetailsProps> = ({
  task, today, members, currentUserId, canAssign, canDelete, canReview, projectName, priorityLabel, plans,
  onMove, onHandIn, onAssign, onDue, onReviewStatus, onDelete,
}) => {
  const { t } = useTranslation();
  const title = raisedTitle(task, t);
  const nameOf = (userId: string) => {
    const member = members.find((candidate) => candidate.id === userId);
    return member && memberName(member);
  };
  const someone = (userId: string) => nameOf(userId) ?? t('weekly.someone');
  const mayWork = canAssign || task.assigneeId === currentUserId;
  // While its documents wait for review the server keeps the task with its author (DELIVERABLE_LOCKED).
  const underReview = task.reviewStatus === 'submitted';
  const origin = originOf(task, plans, today, t);
  // The follow-up of a check says in its description what its origin already says: when it was and what it scored.
  const description = task.sourceType === 'audit_run' && task.descriptionKey ? '' : raisedDescription(task, t);
  const photos = photoRecordOf(task);

  // The one next step. A check is finished by walking the area; work on one's own list needs nobody's review; work
  // whose documents wait is finished by approving them.
  const area = checkedArea(task, areasOf(plans));
  let next: React.ReactNode = null;
  if (task.status !== 'done' && mayWork) {
    if (area) {
      next = (
        <Link to={zonePath(area.planId, area.zone.id)} className={buttonClass({ size: 'touch' })}>
          {t('myDay.checkNow')}
        </Link>
      );
    } else if (task.sourceType === 'self' || (task.status === 'review' && canAssign && !underReview)) {
      next = (
        <Button type="button" size="touch" onClick={() => onMove('done')}>
          {t('tasks.finish')}
        </Button>
      );
    } else if (task.status !== 'review') {
      next = (
        <Button type="button" size="touch" onClick={onHandIn}>
          {t('tasks.handIn')}
        </Button>
      );
    }
  }

  return (
    <div className="space-y-4 pt-3.5" data-testid="task-details">
      <div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label={t('tasks.statusFor', { title })}
            value={task.status}
            onChange={(event) => onMove(event.target.value as WorkTask['status'])}
            className={`${field} min-w-[150px] flex-1`}
          >
            {TASK_COLUMNS.map((option) => (
              <option key={option.key} value={option.key}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
          {next}
        </div>
        <dl className="mt-2.5 text-[15px]">
          <Row label={t('tasks.assignee')}>
            {canAssign ? (
              <>
                <select
                  aria-label={t('tasks.assigneeFor', { title })}
                  value={task.assigneeId ?? ''}
                  disabled={underReview}
                  // null, not undefined: an absent field changes nothing on the server.
                  onChange={(event) => onAssign(event.target.value || null)}
                  className={field}
                >
                  <option value="">{t('tasks.nobodyYet')}</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {memberName(member)}
                    </option>
                  ))}
                </select>
                {underReview && <p className="mt-1 text-[13px] text-gray-600 dark:text-gray-400">{t('tasks.assignUnderReview')}</p>}
              </>
            ) : task.assigneeId ? (
              someone(task.assigneeId)
            ) : (
              <span className="font-semibold text-amber-800 dark:text-amber-300">{t('tasks.unassigned')}</span>
            )}
          </Row>
          <Row label={t('tasks.due')}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {canAssign && (
                <span className="min-w-[150px] flex-1">
                  <DueField label={t('tasks.dueFor', { title })} value={dueDay(task)} onSave={onDue} />
                </span>
              )}
              <span className={isLate(task, today) ? 'font-semibold text-red-700 dark:text-red-300' : ''}>
                {dueWords(task, today, t) || (canAssign ? '' : '-')}
              </span>
            </div>
          </Row>
          {origin && (
            <Row label={t('tasks.origin.label')}>
              {origin.to ? (
                <Link to={origin.to} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
                  {origin.label}
                </Link>
              ) : (
                origin.label
              )}
            </Row>
          )}
          {projectName && <Row label={t('tasks.project')}>{projectName}</Row>}
          <Row label={t('tasks.priority')}>{priorityLabel}</Row>
          <Row label={t('tasks.hours')}>{t('tasks.hoursOf', { actual: task.actualHours || 0, estimated: task.estimatedHours || 0 })}</Row>
        </dl>
        {canAssign && <TaskReceipts key={task.id} taskId={task.id} nameOf={someone} />}
      </div>

      {description && <p className="whitespace-pre-line break-words text-[15px] text-gray-800 dark:text-gray-200">{description}</p>}

      <TaskChecklist
        key={`checklist-${task.id}`}
        taskId={task.id}
        title={photos ? t('tasks.toFix') : undefined}
        canEdit={mayWork}
        nameOf={nameOf}
        isNew={(line) => isNewLine(line, task, today)}
      />

      {photos && (
        <PhotoEvidence
          key={`photos-${task.id}`}
          ownerType={photos.ownerType}
          ownerId={photos.ownerId}
          part={photos.ownerType === 'audit_run' ? null : undefined}
          label={t('photos.evidenceLabel')}
        />
      )}

      <TaskDeliverables
        key={`documents-${task.id}`}
        taskId={task.id}
        reviewStatus={task.reviewStatus}
        // Until the task is handed in, "Send for review" above takes the documents along.
        canSubmit={task.status === 'review' || !mayWork}
        assigneeId={task.assigneeId}
        currentUserId={currentUserId}
        canReview={canReview}
        canManage={canAssign}
        onStatusChange={onReviewStatus}
      />

      <div className="border-t border-gray-200 pt-4 dark:border-gray-700">
        <TaskComments key={`comments-${task.id}`} taskId={task.id} currentUserId={currentUserId} canRemoveAny={canDelete} nameOf={someone} />
      </div>

      {canDelete && (
        <button
          type="button"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-red-700 hover:underline dark:text-red-400"
          aria-label={t('tasks.deleteFor', { title })}
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('common.delete')}
        </button>
      )}
    </div>
  );
};

export default TaskDetails;
