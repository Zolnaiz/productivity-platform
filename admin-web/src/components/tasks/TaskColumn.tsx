/**
 * One stage of the board. It opens with its most pressing cards and a button for the rest, so the page is not
 * hundreds of cards long; a stage few people look at (backlog, done) starts folded into a narrow bar. A card dropped
 * on either form moves its task here.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WorkTask } from '../../types/operations.types';
import { FIRST_CARDS, MORE_CARDS } from './board';

interface TaskColumnProps {
  status: WorkTask['status'];
  label: string;
  tasks: WorkTask[];
  /** The task open beside the board: its card is shown even when it is not among the first. */
  openId?: string;
  /** What the folded bar says beside its count; a column without one is never folded. */
  foldedLabel?: string;
  card: (task: WorkTask) => React.ReactNode;
  /** The id of the task dropped here. */
  onDrop: (taskId: string) => void;
}

const TaskColumn: React.FC<TaskColumnProps> = ({ status, label, tasks, openId, foldedLabel, card, onDrop }) => {
  const { t } = useTranslation();
  const [folded, setFolded] = useState(Boolean(foldedLabel));
  const [room, setRoom] = useState(FIRST_CARDS);
  const [over, setOver] = useState(false);

  const target = {
    'data-testid': `column-${status}`,
    onDragOver: (event: React.DragEvent) => {
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      setOver(false);
      onDrop(event.dataTransfer.getData('text/plain'));
    },
  };
  const surface = `rounded-xl border-2 ${over ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40' : 'border-transparent bg-[#eef0f3] dark:bg-white/5'}`;

  if (folded) {
    return (
      <button
        type="button"
        aria-expanded={false}
        aria-label={t('tasks.unfold', { column: label, count: tasks.length })}
        onClick={() => setFolded(false)}
        {...target}
        className={`${surface} flex min-h-[44px] w-full items-center gap-3 px-3 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-200 dark:text-gray-200 dark:hover:bg-gray-800 lg:w-[52px] lg:flex-col lg:px-0`}
      >
        <span className="text-[15px] tabular-nums">{tasks.length}</span>
        <span className="lg:[writing-mode:vertical-rl]">{foldedLabel}</span>
      </button>
    );
  }

  const shown = tasks.filter((task, index) => index < room || task.id === openId);
  const rest = tasks.length - shown.length;
  return (
    <section aria-label={label} {...target} className={`${surface} min-w-0 flex-1 px-2 py-2.5 lg:min-w-[170px]`}>
      <h2 className="mx-1 mb-2.5 flex items-center gap-2 text-[15px] font-semibold text-gray-900 dark:text-white">
        <span className="flex-1">{label}</span>
        {foldedLabel && (
          <button type="button" className="text-[13px] font-medium text-blue-700 hover:underline dark:text-blue-300" onClick={() => setFolded(true)}>
            {t('tasks.fold')}
          </button>
        )}
        <span className="font-medium tabular-nums text-gray-600 dark:text-gray-400">{tasks.length}</span>
      </h2>
      <ul className="flex flex-col gap-2.5">{shown.map(card)}</ul>
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setRoom((current) => current + MORE_CARDS)}
          className="mt-2 min-h-[44px] w-full rounded-lg text-sm font-semibold text-blue-700 hover:bg-white/70 dark:text-blue-300 dark:hover:bg-gray-800"
        >
          {t('tasks.rest', { count: rest })}
        </button>
      )}
    </section>
  );
};

export default TaskColumn;
