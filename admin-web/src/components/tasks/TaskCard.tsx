/**
 * One card of the board: what is to be done, for which project, who has it and when it is due. The whole card is the
 * link that opens the task (/tasks/:id), and it can be dragged to another stage (TaskColumn takes the drop).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { WorkTask } from '../../types/operations.types';
import { raisedTitle } from '../common/raisedText';
import Avatar from '../common/Avatar';
import { dueWords, isLate } from './board';

/** The link's id: where the keyboard goes back to when the task is closed. */
export const cardId = (taskId: string) => `task-card-${taskId}`;

const REVIEW_TONE = {
  submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  returned: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100',
};

export interface TaskCardProps {
  task: WorkTask;
  today: string;
  projectName?: string;
  /** Who has it: the full name, and the short one the card has room for. */
  owner?: { name: string; short: string };
  /** Whether this task is the one open beside the board. */
  open: boolean;
  /** The board's filters, kept while a task is open. */
  search: string;
}

const TaskCard: React.FC<TaskCardProps> = ({ task, today, projectName, owner, open, search }) => {
  const { t } = useTranslation();
  const due = dueWords(task, today, t);

  return (
    <li
      data-testid="task-card"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', task.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
    >
      <Link
        id={cardId(task.id)}
        to={{ pathname: `/tasks/${task.id}`, search }}
        aria-current={open ? 'true' : undefined}
        // The card is what is dragged; the browser would otherwise drag the link's address.
        draggable={false}
        className={`block rounded-[10px] border bg-white p-3 text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:bg-gray-800 dark:text-white ${
          open ? 'border-blue-600 ring-1 ring-blue-600' : 'border-gray-200 hover:border-gray-400 dark:border-gray-700 dark:hover:border-gray-500'
        }`}
      >
        <span className="line-clamp-3 break-words text-[15px] font-medium leading-snug">{raisedTitle(task, t)}</span>
        {projectName && <span className="mt-[3px] block truncate text-[13px] text-gray-600 dark:text-gray-400">{projectName}</span>}
        {task.reviewStatus && (
          <span
            data-testid="card-review-status"
            className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${REVIEW_TONE[task.reviewStatus]}`}
          >
            {t(`tasks.reviewBadge.${task.reviewStatus}`)}
          </span>
        )}
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[13px] text-gray-700 dark:text-gray-300">
          {owner ? (
            <>
              <Avatar name={owner.name} />
              {/* Its whole width or a line of its own for the day: never a name cut to one letter. */}
              <span className="max-w-[calc(100%-30px)] shrink-0 grow truncate">{owner.short}</span>
            </>
          ) : (
            <span className="shrink-0 grow font-semibold text-amber-800 dark:text-amber-300">{t('tasks.unassigned')}</span>
          )}
          {due && (
            <span
              className={`whitespace-nowrap font-semibold ${isLate(task, today) ? 'text-red-700 dark:text-red-300' : 'text-gray-600 dark:text-gray-400'}`}
            >
              {due}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
};

export default TaskCard;
