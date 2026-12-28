/**
 * Runs a 5S audit for one zone question by question, with the standard's photos beside each question.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { buttonClass } from '../common/buttonStyles';
import { operationsService } from '../../services/operations.service';
import { AuditRun, AuditTemplate } from '../../types/operations.types';
import { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { AuditAnswers, answersForRun, scoreAnswers, unansweredQuestions } from './auditAnswers';
import ChecklistQuestions, { goToQuestion } from '../common/ChecklistQuestions';
import { tierForRole, tiersForRole } from './tierRules';
import StandardPhoto from './StandardPhoto';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning';

interface ZoneAuditWalkProps {
  plan: FiveSLayoutPlan;
  zone: FiveSZone;
  /** The signed-in person's role, which decides the layers they may record. */
  role?: string;
  /**
   * The recorded run, and the questions it fell short on - what a photograph
   * most needs to show.
   */
  onRecorded: (run: AuditRun, shortfalls: Array<{ id: string; text: string }>) => void;
  onClose: () => void;
}

/**
 * Walking a checklist in the area it is about.
 *
 * An audit used to be something typed up afterwards at a desk, from notes and
 * memory. The checks that matter are the daily ones, and a person doing a
 * daily check is holding a phone in front of the shelf they are looking at —
 * so the questions come to them, one column, with answers big enough to tap
 * without looking.
 *
 * What is recorded is a full run: the same template, the same scoring and the
 * same score the audit page writes, so a walk means the same thing wherever it
 * was recorded. The server does the rest — it writes the score onto the zone,
 * which repaints the floor plan and resets this layer's clock.
 */
const ZoneAuditWalk: React.FC<ZoneAuditWalkProps> = ({ plan, zone, role, onRecorded, onClose }) => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const [templates, setTemplates] = useState<AuditTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [answers, setAnswers] = useState<AuditAnswers>({});
  const [tier, setTier] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // Set by pressing Record too early, and cleared by a different checklist.
  const [missing, setMissing] = useState<string[]>([]);
  // Pulling a phone's page down reloads it; the browser asks before the answers go with it.
  useUnsavedWarning(Object.keys(answers).length > 0);

  // The layers this person may record, and the one they are most likely doing.
  const layers = useMemo(() => tiersForRole(plan.auditTiers, role), [plan.auditTiers, role]);

  useEffect(() => {
    let active = true;

    operationsService
      .getAuditTemplates()
      .then((loaded) => {
        if (!active) return;
        // 5S checklists only: this is a 5S area, and a phone is the wrong
        // place to scroll past a compliance questionnaire to find one.
        const usable = loaded.filter((template) => template.isActive && template.category === '5s');
        setTemplates(usable);
        setTemplateId(usable[0]?.id || '');
      })
      .catch(() => active && setLoadFailed(true))
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setTier(String(tierForRole(plan.auditTiers, role)?.tier ?? ''));
  }, [plan.auditTiers, role]);

  /**
   * A layer can name its own checklist, and now something reads it.
   *
   * Higher layers usually ask fewer questions — a manager's monthly walk is
   * not the operator's daily one — and a layer that says which paper it uses
   * was being ignored, so every layer walked the same questions.
   *
   * Only when that checklist is one this organization still has: a template
   * that was retired must not leave somebody holding a phone with nothing to
   * answer.
   */
  useEffect(() => {
    const wanted = layers.find((layer) => String(layer.tier) === tier)?.templateId;

    if (wanted && templates.some((item) => item.id === wanted)) {
      setTemplateId(wanted);
      setAnswers({});
      setMissing([]);
    }
  }, [tier, layers, templates]);

  const template = templates.find((item) => item.id === templateId);
  const score = useMemo(() => scoreAnswers(template, answers), [answers, template]);
  const left = unansweredQuestions(template, answers).filter((question) => missing.includes(question.id)).length;

  const answer = (questionId: string, value: string) =>
    setAnswers((current) => ({ ...current, [questionId]: value }));

  const record = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!template) return;

    const unanswered = unansweredQuestions(template, answers).map((question) => question.id);
    setMissing(unanswered);
    if (unanswered.length) {
      goToQuestion(unanswered[0]);
      return;
    }

    setSaving(true);
    setFailed(false);

    try {
      const run = await operationsService.createAuditRun({
        templateId: template.id,
        zoneId: zone.id,
        tier: tier ? Number(tier) : undefined,
        // Kept so the run still reads sensibly once the zone has been renamed
        // or retired, which is the normal end of a 5S area.
        location: `${zone.code} - ${zone.name}`,
        score,
        status: 'submitted',
        answers: answersForRun(template, answers),
      });

      onRecorded(
        run,
        template.questions
          .filter((question) =>
            question.type === 'score'
              ? Number(answers[question.id] || 0) < (question.maxScore || 5)
              : question.type === 'yes_no' && answers[question.id] !== 'yes',
          )
          .map((question) => ({ id: question.id, text: question.text })),
      );
    } catch {
      // The same rule as the red tag: somebody who believes they have recorded
      // a check and has not is worse off than somebody who knows.
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p className="mt-3 text-sm text-gray-500" role="status">
        {t('zone.auditLoading')}
      </p>
    );
  }

  if (loadFailed || !template) {
    return (
      <div className="mt-3 space-y-2">
        <p className="text-sm text-gray-500">
          {loadFailed ? t('zone.auditLoadFailed') : t('zone.auditNoTemplate')}
        </p>
        {/* The library of ready checklists is one press away for whoever may add one; the others know whom to ask. */}
        {!loadFailed &&
          (hasPermission('templates:create') ? (
            <Link to="/audit-templates" className={buttonClass({ size: 'touch', fullWidth: true })}>
              {t('zone.auditAddTemplate')}
            </Link>
          ) : (
            <p className="text-sm text-gray-600 dark:text-gray-400">{t('zone.auditAskAdmin')}</p>
          ))}
        <button
          type="button"
          className="w-full rounded-lg border border-gray-300 py-3 text-sm dark:border-gray-600 dark:text-gray-200"
          onClick={onClose}
        >
          {t('common.cancel')}
        </button>
      </div>
    );
  }

  return (
    <form className="mt-3 space-y-4" onSubmit={record}>
      {/* What the area should look like, at the top of the checklist it is judged by. */}
      <StandardPhoto zoneId={zone.id} />
      {templates.length > 1 && (
        <label className="block text-sm">
          <span className="text-gray-500">{t('zone.auditChecklist')}</span>
          <select
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-3 text-base dark:border-gray-600 dark:bg-gray-900"
            value={templateId}
            onChange={(event) => {
              setTemplateId(event.target.value);
              // A different checklist asks different questions; keeping the
              // old answers would score one walk against another's paper.
              setAnswers({});
              setMissing([]);
            }}
          >
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}

      {layers.length > 1 && (
        <label className="block text-sm">
          <span className="text-gray-500">{t('zone.auditLayer')}</span>
          <select
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-3 text-base dark:border-gray-600 dark:bg-gray-900"
            value={tier}
            onChange={(event) => setTier(event.target.value)}
          >
            {layers.map((layer) => (
              <option key={layer.tier} value={layer.tier}>
                {layer.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <ChecklistQuestions questions={template.questions} answers={answers} onAnswer={answer} missing={missing} />

      {/*
        The score as it stands, so somebody can see what they are about to
        record before they record it rather than after.
      */}
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {t('zone.auditScoreSoFar')} <span className="font-medium tabular-nums">{score}%</span>
      </p>

      {left > 0 && (
        <p role="alert" className="text-sm font-medium text-amber-800 dark:text-amber-300">
          {t('zone.auditUnanswered', { count: left })}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="zone-audit-submit"
          disabled={saving}
          className="flex-1 rounded-lg bg-blue-600 py-3 text-sm font-medium text-white disabled:opacity-40"
        >
          {t('zone.auditSubmit')}
        </button>
        <button
          type="button"
          className="rounded-lg border border-gray-300 px-4 py-3 text-sm dark:border-gray-600 dark:text-gray-200"
          onClick={onClose}
        >
          {t('common.cancel')}
        </button>
      </div>

      {failed && <p className="text-sm text-red-700">{t('zone.auditFailed')}</p>}
    </form>
  );
};

export default ZoneAuditWalk;
