/**
 * What people wrote under a task, oldest first, and the box to write the next. The person the task is with and the
 * one who gave it out are told by the server. A remark is taken back, never edited, so an answer keeps its question.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { TaskComment, taskCommentsService } from '../../services/taskComments.service';
import { stampDayTime } from '../../utils/localDay';
import Avatar from '../common/Avatar';
import Button from '../common/Button';

interface TaskCommentsProps {
  taskId: string;
  currentUserId?: string;
  /** tasks:delete - may take back anybody's. */
  canRemoveAny: boolean;
  nameOf: (userId: string) => string;
}

const TaskComments: React.FC<TaskCommentsProps> = ({ taskId, currentUserId, canRemoveAny, nameOf }) => {
  const { t } = useTranslation();
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    taskCommentsService
      .list(taskId)
      .then((loaded) => active && setComments(loaded))
      .catch((loadError) => active && setError(apiErrorMessage(loadError, t)));
    return () => {
      active = false;
    };
  }, [taskId, t]);

  const run = async (change: () => Promise<TaskComment[]>) => {
    setBusy(true);
    setError(null);
    try {
      setComments(await change());
      return true;
    } catch (changeError) {
      setError(apiErrorMessage(changeError, t));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (draft.trim() && (await run(() => taskCommentsService.add(taskId, draft)))) setDraft('');
  };

  return (
    <section aria-label={t('tasks.comments.title')} className="space-y-3" data-testid="task-comments">
      {comments.length > 0 && (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-2.5 text-[15px]">
              <Avatar name={nameOf(comment.authorId)} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-gray-600 dark:text-gray-400">
                  <span className="font-semibold text-gray-900 dark:text-white">{nameOf(comment.authorId)}</span>
                  {stampDayTime(comment.createdAt)}
                  {(canRemoveAny || comment.authorId === currentUserId) && (
                    <button
                      type="button"
                      disabled={busy}
                      className="ml-auto hover:text-red-700 hover:underline dark:hover:text-red-400"
                      onClick={() => void run(() => taskCommentsService.remove(taskId, comment.id))}
                    >
                      {t('tasks.comments.remove')}
                    </button>
                  )}
                </p>
                <p className="whitespace-pre-line break-words text-gray-900 dark:text-gray-100">{comment.text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(event) => void send(event)} className="flex gap-2">
        <input
          value={draft}
          maxLength={2000}
          onChange={(event) => setDraft(event.target.value)}
          aria-label={t('tasks.comments.title')}
          placeholder={t('tasks.comments.placeholder')}
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3.5 text-[15px] text-gray-900 placeholder:text-gray-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-400"
        />
        {draft.trim() && (
          <Button type="submit" size="touch" disabled={busy}>
            {t('tasks.comments.send')}
          </Button>
        )}
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
};

export default TaskComments;
