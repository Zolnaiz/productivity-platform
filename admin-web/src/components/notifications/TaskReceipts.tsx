/**
 * Who was told about a task and whether they have read it (PLAN_V2 §2), in the task window for whoever gives out
 * work: "Told Bat 11.26 10:15 · read 10:40", or "not read yet". From GET /notifications/receipts/task/:id; the
 * server refuses anyone who cannot give out work, so this is shown only to them.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { notificationService, TaskReceipt } from '../../services/notification.service';
import { stampDayTime } from '../../utils/localDay';

interface TaskReceiptsProps {
  taskId: string;
  nameOf: (userId: string) => string;
}

const TaskReceipts = ({ taskId, nameOf }: TaskReceiptsProps) => {
  const { t } = useTranslation();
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

  return (
    <ul className="space-y-1 text-xs text-gray-700 dark:text-gray-300" aria-label={t('tasks.receipts.title')} data-testid="task-receipts">
      {rows.map((row, index) => (
        <li key={`${row.userId}-${index}`}>
          {t('tasks.receipts.told', { name: nameOf(row.userId), when: stampDayTime(row.toldAt) })}
          {' · '}
          {row.readAt ? t('tasks.receipts.read', { when: stampDayTime(row.readAt) }) : <strong>{t('tasks.receipts.unread')}</strong>}
        </li>
      ))}
    </ul>
  );
};

export default TaskReceipts;
