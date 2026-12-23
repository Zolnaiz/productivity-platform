/**
 * The board's work as a to-do list: what is open first, soonest due first, finished work last. A tick finishes a task
 * where it stands; its title opens it.
 */
import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { WorkTask } from '../../types/operations.types';
import { raisedTitle } from '../common/raisedText';
import { scrollArea } from '../common/scrollArea';
import { dueWords, isLate, openFirst, TASK_COLUMNS } from './board';

/** Rows the list opens with, and how many more each press of "the rest" adds. */
const ROWS = 50;

const PRIORITY_DOT: Record<string, string> = { high: 'bg-red-500', medium: 'bg-amber-500', low: 'bg-gray-400' };

interface TaskTableProps {
  tasks: WorkTask[];
  today: string;
  openId?: string;
  search: string;
  nameOf: (userId?: string) => string | null;
  projectName: (projectId?: string) => string | undefined;
  priorityLabel: (task: WorkTask) => string;
  onToggleDone: (task: WorkTask) => void;
}

const TaskTable: React.FC<TaskTableProps> = ({ tasks, today, openId, search, nameOf, projectName, priorityLabel, onToggleDone }) => {
  const { t } = useTranslation();
  const [room, setRoom] = useState(ROWS);
  const rows = [...tasks].sort(openFirst).slice(0, room);

  return (
    <div className={`${scrollArea} min-w-0 rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800`} tabIndex={0}>
      <table className="w-full min-w-[760px] text-left text-[15px]" data-testid="task-list">
        <thead className="border-b border-gray-200 text-[13px] text-gray-600 dark:border-gray-700 dark:text-gray-400">
          <tr>
            <th scope="col" className="w-12 px-4 py-3">
              <span className="sr-only">{t('tasks.status.done')}</span>
            </th>
            {['tasks.taskTitle', 'tasks.assignee', 'tasks.project', 'tasks.dueDate', 'tasks.priority', 'tasks.statusHeader'].map((key) => (
              <th key={key} scope="col" className="px-2 py-3 font-medium">
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
          {rows.map((task) => {
            const done = task.status === 'done';
            const title = raisedTitle(task, t);
            return (
              <tr key={task.id} className={`${done ? 'text-gray-600 dark:text-gray-400' : 'text-gray-800 dark:text-gray-200'} ${task.id === openId ? 'bg-blue-50 dark:bg-blue-950/30' : ''}`}>
                <td className="px-2 py-1">
                  <button
                    type="button"
                    onClick={() => onToggleDone(task)}
                    aria-pressed={done}
                    aria-label={t('tasks.doneFor', { title })}
                    className="group flex h-10 w-10 items-center justify-center"
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                        done
                          ? 'border-green-600 bg-green-600 text-white'
                          : 'border-gray-400 text-transparent group-hover:border-green-600 group-hover:text-green-600 dark:border-gray-500'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                </td>
                <td className="px-2 py-2">
                  <Link
                    to={{ pathname: `/tasks/${task.id}`, search }}
                    aria-current={task.id === openId ? 'true' : undefined}
                    className={`hover:underline ${done ? 'line-through' : 'font-medium text-gray-900 dark:text-white'}`}
                  >
                    {title}
                  </Link>
                </td>
                <td className="px-2 py-2">
                  {nameOf(task.assigneeId) ?? <span className="font-medium text-amber-800 dark:text-amber-300">{t('tasks.unassigned')}</span>}
                </td>
                <td className="px-2 py-2">{projectName(task.projectId) ?? '-'}</td>
                <td className={`whitespace-nowrap px-2 py-2 ${isLate(task, today) ? 'font-semibold text-red-700 dark:text-red-300' : ''}`}>
                  {dueWords(task, today, t) || '-'}
                </td>
                <td className="px-2 py-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${PRIORITY_DOT[task.priority] ?? 'bg-gray-400'}`} aria-hidden="true" />
                    {priorityLabel(task)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-2 py-2">{t(TASK_COLUMNS.find((column) => column.key === task.status)?.labelKey ?? '')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {tasks.length > room && (
        <button
          type="button"
          onClick={() => setRoom((current) => current + ROWS)}
          className="min-h-[44px] w-full border-t border-gray-200 text-sm font-semibold text-blue-700 hover:bg-gray-50 dark:border-gray-700 dark:text-blue-300 dark:hover:bg-gray-700"
        >
          {t('tasks.rest', { count: tasks.length - room })}
        </button>
      )}
    </div>
  );
};

export default TaskTable;
