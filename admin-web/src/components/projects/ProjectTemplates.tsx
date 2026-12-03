/**
 * Project templates on the web (PLAN_V2 M2), in two pieces:
 *
 *  - `FromTemplateButton` sits on the projects page beside "New project". It opens the organisation's templates;
 *    picking one asks for the new project's name and start day, and the server lays the phases, steps (with nobody
 *    on them yet), what waits for what and the checklists out from that day. The new project's plan page opens.
 *    A template no longer wanted is removed here, after a confirmation; projects made from it stay.
 *  - `SaveAsTemplateButton` sits on a project's plan page and saves that plan under a name.
 *
 * Both are shown only to whoever may create projects, and not in the demo workspace (projectTemplate.service.ts).
 */
import React, { useState } from 'react';
import { Copy, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import Input from '../common/Input';
import Modal from '../common/Modal';
import { apiErrorMessage } from '../../i18n/apiError';
import { ProjectTemplateSummary, projectTemplateService } from '../../services/projectTemplate.service';
import { localDay } from '../../utils/localDay';

export const FromTemplateButton: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<ProjectTemplateSummary[] | null>(null);
  const [chosen, setChosen] = useState<ProjectTemplateSummary | null>(null);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(localDay());
  const [busy, setBusy] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<ProjectTemplateSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openList = async () => {
    setOpen(true);
    setChosen(null);
    setError(null);
    setTemplates(null);
    try {
      setTemplates(await projectTemplateService.list());
    } catch (failure) {
      setTemplates([]);
      setError(apiErrorMessage(failure, t));
    }
  };

  const choose = (template: ProjectTemplateSummary) => {
    setChosen(template);
    setName(template.name);
    setStartDate(localDay());
    setError(null);
  };

  const apply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!chosen || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const made = await projectTemplateService.apply(chosen.id, { name: name.trim(), startDate });
      setOpen(false);
      navigate(`/projects/${made.projectId}/plan`);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (template: ProjectTemplateSummary) => {
    setBusy(true);
    setError(null);
    try {
      await projectTemplateService.remove(template.id);
      setTemplates((current) => (current ?? []).filter((item) => item.id !== template.id));
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
      setPendingRemove(null);
    }
  };

  if (!projectTemplateService.templatesAvailable()) return null;

  return (
    <>
      <Button icon={Copy} type="button" variant="outline" onClick={openList}>
        {t('templates.fromTemplate')}
      </Button>

      <Modal isOpen={open} onClose={() => setOpen(false)} title={chosen ? t('templates.startTitle', { name: chosen.name }) : t('templates.title')}>
        {error && (
          <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {!chosen && templates === null && <p className="text-sm text-gray-500">{t('templates.loading')}</p>}
        {!chosen && templates?.length === 0 && <p className="text-sm text-gray-500">{t('templates.none')}</p>}
        {!chosen && Boolean(templates?.length) && (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {templates?.map((template) => (
              <li key={template.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="font-medium text-gray-900 dark:text-white">{template.name}</div>
                  <div className="text-xs text-gray-500">
                    {t('templates.shape', { phases: template.phases.length, steps: template.steps })}
                    {template.phases.length > 0 && ` · ${template.phases.join(' → ')}`}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" size="sm" onClick={() => choose(template)}>
                    {t('templates.use')}
                  </Button>
                  <button
                    type="button"
                    className="text-sm text-gray-600 hover:text-red-700 hover:underline dark:text-gray-400 dark:hover:text-red-300"
                    aria-label={t('templates.removeFor', { name: template.name })}
                    onClick={() => setPendingRemove(template)}
                  >
                    {t('templates.remove')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {chosen && (
          <form onSubmit={apply} className="space-y-4">
            <Input label={t('projects.name')} value={name} onChange={(event) => setName(event.target.value)} required />
            <Input label={t('templates.startDate')} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
            <p className="text-xs text-gray-500">{t('templates.applyHint')}</p>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" type="button" onClick={() => setChosen(null)}>
                {t('templates.back')}
              </Button>
              <Button type="submit" disabled={busy || !name.trim()}>
                {t('templates.create')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingRemove)}
        title={t('templates.removeTitle')}
        message={t('templates.removeWarning', { name: pendingRemove?.name ?? '' })}
        confirmLabel={t('templates.remove')}
        destructive
        loading={busy}
        onConfirm={() => pendingRemove && remove(pendingRemove)}
        onCancel={() => setPendingRemove(null)}
      />
    </>
  );
};

export const SaveAsTemplateButton: React.FC<{ projectId: string; projectName: string }> = ({ projectId, projectName }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(projectName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const saved = await projectTemplateService.saveFrom(projectId, name.trim());
      setOpen(false);
      setMessage({ tone: 'ok', text: t('templates.saved', { name: saved.name, steps: saved.steps }) });
    } catch (failure) {
      setMessage({ tone: 'error', text: apiErrorMessage(failure, t) });
    } finally {
      setBusy(false);
    }
  };

  if (!projectTemplateService.templatesAvailable()) return null;

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        icon={Save}
        type="button"
        variant="outline"
        onClick={() => {
          setName(projectName);
          setMessage(null);
          setOpen(true);
        }}
      >
        {t('templates.saveAs')}
      </Button>
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${message.tone === 'error' ? 'text-red-700 dark:text-red-300' : 'text-green-700 dark:text-green-300'}`}>
          {message.text}
        </p>
      )}
      <Modal isOpen={open} onClose={() => setOpen(false)} title={t('templates.saveAs')}>
        <form onSubmit={save} className="space-y-4">
          <Input label={t('templates.name')} value={name} onChange={(event) => setName(event.target.value)} required />
          <p className="text-xs text-gray-500">{t('templates.saveHint')}</p>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {t('templates.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
