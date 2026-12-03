/**
 * Who was told about a task and whether they have read it (PLAN_V2 §2), in the task window for whoever gives out
 * work: "Told Bat 11.26 10:15 · read 10:40", or "not read yet". From GET /notifications/receipts/task/:id; the
 * server refuses anyone who cannot give out work, so this is shown only to them.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { notificationService, TaskReceipt } from '../../services/notification.service';

interface TaskReceiptsProps {
  taskId: string;
  nameOf: (userId: string) => string;
}

const TaskReceipts = ({ taskId, nameOf }: TaskReceiptsProps) => {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<TaskReceipt[]>([]);

  useEffect(() => {
    let cancelled = false;
    notificationService
      .taskReceipts(taskId)
      .then((loaded) => !cancelled && setRows(loaded))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  if (!rows.length) return null;
  const when = (iso: string) =>
    new Date(iso).toLocaleString(i18n.language === 'mn' ? 'mn-MN' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });

  return (
    <ul className="space-y-1 text-xs text-gray-700 dark:text-gray-300" aria-label={t('tasks.receipts.title')} data-testid="task-receipts">
      {rows.map((row, index) => (
        <li key={`${row.userId}-${index}`}>
          {t('tasks.receipts.told', { name: nameOf(row.userId), when: when(row.toldAt) })}
          {' · '}
          {row.readAt ? t('tasks.receipts.read', { when: when(row.readAt) }) : <strong>{t('tasks.receipts.unread')}</strong>}
        </li>
      ))}
    </ul>
  );
};

export default TaskReceipts;
