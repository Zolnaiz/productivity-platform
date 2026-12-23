/**
 * The frame an open task stands in: beside the board where there is room for both, over it (Modal) where there is
 * not. Its head says where the task came from, copies the task's address and closes it; Escape closes it too, and the
 * keyboard goes back to the card it was opened from.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, Link2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import Modal from '../common/Modal';
import { cardId } from './TaskCard';

interface TaskPanelProps {
  taskId: string;
  title: string;
  /** «Шалгалтаас үүссэн засвар»: why there is such a task. */
  badge?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const iconButton =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-gray-300 dark:hover:bg-gray-700';

const TaskPanel: React.FC<TaskPanelProps> = ({ taskId, title, badge, onClose, children }) => {
  const { t } = useTranslation();
  const beside = useMediaQuery('(min-width: 1280px)');
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);

  useEffect(() => {
    setCopied(null);
    if (beside) heading.current?.focus();
  }, [taskId, beside]);

  // Closing leaves the keyboard nowhere, so it goes back to the card of the task that was open last.
  const shown = useRef(taskId);
  shown.current = taskId;
  useEffect(
    () => () => {
      window.setTimeout(() => {
        if (document.activeElement === document.body) document.getElementById(cardId(shown.current))?.focus({ preventScroll: true });
      });
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tasks/${taskId}`);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };

  const head = (
    <div className="flex items-center">
      <span className="flex-1 text-[13px] font-semibold text-blue-700 dark:text-blue-300">{badge}</span>
      <span role="status" className="text-[13px] text-gray-600 dark:text-gray-400">
        {copied && t(copied === 'yes' ? 'tasks.panel.copied' : 'tasks.panel.notCopied')}
      </span>
      <button type="button" aria-label={t('tasks.panel.copyLink')} title={t('tasks.panel.copyLink')} onClick={() => void copy()} className={iconButton}>
        {copied === 'yes' ? <Check className="h-5 w-5" aria-hidden="true" /> : <Link2 className="h-5 w-5" aria-hidden="true" />}
      </button>
      {beside && (
        <button type="button" aria-label={t('common.close')} onClick={onClose} className={iconButton}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  if (!beside) {
    return (
      <Modal isOpen onClose={onClose} title={title} size="lg">
        <div className="-mt-2">{head}</div>
        {children}
      </Modal>
    );
  }
  return (
    <aside
      aria-labelledby={titleId}
      data-testid="task-panel"
      // The dialogs the page opens stand outside the panel and hold the keyboard, so this Escape is never theirs.
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="sticky top-20 max-h-[calc(100vh-6rem)] w-[clamp(340px,38%,434px)] shrink-0 overflow-y-auto rounded-xl border border-gray-200 bg-white px-5 pb-5 pt-2.5 shadow-[0_8px_24px_rgba(17,24,39,0.10)] dark:border-gray-700 dark:bg-gray-800"
    >
      <div className="-mr-2.5">{head}</div>
      <h2 id={titleId} ref={heading} tabIndex={-1} className="break-words text-xl font-bold leading-snug text-gray-900 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 dark:text-white">
        {title}
      </h2>
      {children}
    </aside>
  );
};

export default TaskPanel;
