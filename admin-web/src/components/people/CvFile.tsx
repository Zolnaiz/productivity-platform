/**
 * A person's CV as a file (PLAN_V2 M4), under the CV they write in CredentialsSection. The person adds a PDF or Word
 * file (a new one replaces the old) and removes it; a manager of people downloads it, which the server audit-logs.
 * Anybody else never gets here: the card carries the CV only for the person and their managers, and the server
 * refuses the rest (backend operations/cv-file.ts).
 */
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import { apiErrorMessage } from '../../i18n/apiError';
import { CV_ACCEPT, cvFileService, CvFileView } from '../../services/cvFile.service';
import { dayOfStamp } from '../../utils/localDay';

const CvFile: React.FC<{ userId: string }> = ({ userId }) => {
  const { t } = useTranslation();
  const [view, setView] = useState<CvFileView | null>(null);
  const [busy, setBusy] = useState(false);
  /** Asking before the file is removed: the server keeps no copy. */
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    cvFileService
      .get(userId)
      .then((loaded) => active && setView(loaded))
      // Without it the written CV above still stands.
      .catch(() => active && setView(null));
    return () => {
      active = false;
    };
  }, [userId]);

  /** Runs one change and shows what the server now holds, or why it refused. */
  const run = async (step: () => Promise<CvFileView | void>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await step();
      if (next) setView(next);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  if (!view || (!view.file && !view.canChange)) return null;
  const { file, canChange } = view;

  return (
    <div className="mt-2 space-y-1 text-sm" data-testid="cv-file">
      {file ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="text-blue-600 underline hover:text-blue-800 dark:text-blue-400" onClick={() => run(() => cvFileService.download(userId, file))}>
            {t('org.credentials.cvFile.download', { name: file.fileName })}
          </button>
          <span className="text-gray-500">{dayOfStamp(file.createdAt)}</span>
          {canChange && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRemoving(true)}>
              {t('org.credentials.cvFile.remove')}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-gray-500">{t('org.credentials.cvFile.none')}</p>
      )}
      {canChange && (
        <>
          <input
            ref={picker}
            type="file"
            accept={CV_ACCEPT}
            className="sr-only"
            aria-label={t('org.credentials.cvFile.choose')}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              event.target.value = '';
              if (chosen) run(() => cvFileService.upload(chosen));
            }}
          />
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
            {file ? t('org.credentials.cvFile.replace') : t('org.credentials.cvFile.add')}
          </Button>
        </>
      )}
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
      {file && (
        <ConfirmDialog
          isOpen={removing}
          title={t('common.removeFileTitle')}
          message={t('common.removeFileAsk', { name: file.fileName })}
          confirmLabel={t('common.delete')}
          cancelLabel={t('common.cancel')}
          destructive
          onConfirm={() => {
            setRemoving(false);
            void run(() => cvFileService.remove(file.id));
          }}
          onCancel={() => setRemoving(false)}
        />
      )}
    </div>
  );
};

export default CvFile;
