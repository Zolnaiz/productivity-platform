import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import Input from '../components/common/Input';
import Select from '../components/common/Select';
import { fiveSLayoutService } from '../services/fiveSLayout.service';
import { operationsService } from '../services/operations.service';
import { AuditRun, AuditTemplate } from '../types/operations.types';
import { AuditTier, FiveSZone } from '../types/fiveS.types';
import { readAuditTiers } from '../components/fives/tierRules';
import { AuditAnswers, answersForRun, scoreAnswers } from '../components/fives/auditAnswers';
import { useSaveFailure } from '../hooks/useSaveFailure';
import FiveSTemplateLibrary from '../components/fives/FiveSTemplateLibrary';
import { useAuth } from '../contexts/AuthContext';
import { AUDIT_PASSING_SCORE } from '../components/charts/palette';

/**
 * The mark an area has to reach: the one 5S pass mark the charts and the map use too.
 *
 * Only the wording on this screen depends on it: what a failing score actually
 * causes — the corrective task, its urgency and its due date — is decided in
 * `backend/src/operations/audit-records.ts`, so every way of submitting a run
 * produces the same work.
 */
const PASSING_SCORE = AUDIT_PASSING_SCORE;

const AuditTemplatesPage: React.FC = () => {
  const { t } = useTranslation();
  const saveFailed = useSaveFailure();
  const { hasPermission } = useAuth();
  const [templates, setTemplates] = useState<AuditTemplate[]>([]);
  const [runs, setRuns] = useState<AuditRun[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [zones, setZones] = useState<FiveSZone[]>([]);
  const [tiers, setTiers] = useState<AuditTier[]>([]);
  const [tier, setTier] = useState('');
  const [answers, setAnswers] = useState<AuditAnswers>({});
  const [actionMessage, setActionMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [industryFilter, setIndustryFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  useEffect(() => {
    let active = true;

    const loadAudits = async () => {
      try {
        const [templateItems, runItems, plan] = await Promise.all([
          operationsService.getAuditTemplates(),
          operationsService.getAuditRuns(),
          fiveSLayoutService.getPlan(),
        ]);

        if (!active) return;
        setTemplates(templateItems);
        setSelectedTemplateId(templateItems[0]?.id || '');
        setRuns(runItems);
        setZones(plan.zones);
        setTiers(readAuditTiers(plan.auditTiers));
      } catch {
        if (active) setError(t('auditTemplates.loadFailed'));
      } finally {
        if (active) setLoading(false);
      }
    };

    loadAudits();

    return () => {
      active = false;
    };
  }, []);

  /*
    A layer can name its own checklist, and choosing the layer opens it — the
    same rule the phone follows, so a walk recorded at a desk asks the same
    questions as the one recorded in the area. Only if that checklist still
    exists: a retired template must not empty the form.
  */
  useEffect(() => {
    const wanted = tiers.find((item) => String(item.tier) === tier)?.templateId;

    if (wanted && templates.some((template) => template.id === wanted)) {
      setSelectedTemplateId(wanted);
      setAnswers({});
    }
  }, [tier, tiers, templates]);

  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);
  const industries = useMemo(
    () => Array.from(new Set(templates.map((template) => template.industry || 'General'))).sort(),
    [templates],
  );
  const categories = useMemo(
    () => Array.from(new Set(templates.map((template) => template.category))).sort(),
    [templates],
  );
  const filteredTemplates = useMemo(
    () =>
      templates.filter((template) => {
        const industry = template.industry || 'General';
        const matchesIndustry = industryFilter === 'all' || industry === industryFilter;
        const matchesCategory = categoryFilter === 'all' || template.category === categoryFilter;
        return matchesIndustry && matchesCategory;
      }),
    [categoryFilter, industryFilter, templates],
  );

  // The same arithmetic the phone uses, so a walk scores the same whether it
  // was recorded at a desk or standing in the area.
  const score = useMemo(() => scoreAnswers(selectedTemplate, answers), [answers, selectedTemplate]);

  /**
   * Chases a run whose area has not improved.
   *
   * Recording a run already raises its own follow-up, so this is for the runs
   * that predate that and for an area that keeps failing. The server writes
   * the task, which is why nothing about its wording is decided here.
   */
  const raiseFollowUp = async (run: AuditRun) => {
    try {
      await operationsService.raiseAuditFollowUp(run.id);
    } catch (error) {
      // Said, not left as a rejected promise nobody hears and a message that it worked.
      saveFailed(error);
      return;
    }
    setActionMessage(
      t('auditTemplates.correctiveCreated', {
        place: run.location || t('auditTemplates.noZone'),
      }),
    );
  };

  const submitAudit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedTemplate) return;

    const zone = zones.find((item) => item.id === zoneId);

    const auditRun: AuditRun = {
      id: `local-audit-${Date.now()}`,
      templateId: selectedTemplate.id,
      zoneId: zoneId || undefined,
      // Which layer this check was. The server resets that layer's clock.
      tier: tier ? Number(tier) : undefined,
      // Kept for audits of places that are not on the map, and so a run still
      // reads sensibly in a list once a zone has been renamed or removed.
      location: zone ? `${zone.code} - ${zone.name}` : undefined,
      score,
      status: 'submitted',
      answers: answersForRun(selectedTemplate, answers),
    };

    setRuns((current) => [auditRun, ...current]);
    setAnswers({});
    setZoneId('');

    const place = auditRun.location || selectedTemplate.title;

    /*
      The server writes the score onto the zone and raises the corrective work
      a failing score calls for. Both used to be done here, which meant they
      happened only for an audit typed up at this desk: a check walked on a
      phone repainted nothing and raised nothing, and the person walking it
      usually cannot create tasks at all.
    */
    try {
      await operationsService.createAuditRun(auditRun);
    } catch (error) {
      // Not left in the list looking recorded.
      setRuns((current) => current.filter((item) => item.id !== auditRun.id));
      saveFailed(error);
      return;
    }

    setActionMessage(
      auditRun.score < PASSING_SCORE
        ? t('auditTemplates.correctiveCreated', { place })
        : zone
          ? t('auditTemplates.zoneScoreUpdated', { place })
          : t('auditTemplates.submitted'),
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('auditTemplates.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('auditTemplates.subtitle')}</p>
      </div>

      {hasPermission('templates:create') && (
        <FiveSTemplateLibrary
          existing={templates}
          onAdded={(template) => setTemplates((current) => [template, ...current])}
        />
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <Card loading>
          <div />
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('auditTemplates.templates')}</div>
          <div className="mt-2 text-3xl font-semibold text-gray-900 dark:text-white">{templates.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('auditTemplates.industries')}</div>
          <div className="mt-2 text-3xl font-semibold text-gray-900 dark:text-white">{industries.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('auditTemplates.categories')}</div>
          <div className="mt-2 text-3xl font-semibold text-gray-900 dark:text-white">{categories.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('auditTemplates.auditRuns')}</div>
          <div className="mt-2 text-3xl font-semibold text-gray-900 dark:text-white">{runs.length}</div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
        <Card title={t('auditTemplates.runAudit')} subtitle={selectedTemplate?.description}>
          <form onSubmit={submitAudit} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Select
                label={t('auditTemplates.template')}
                value={selectedTemplateId}
                onChange={(event) => {
                  setSelectedTemplateId(event.target.value);
                  setAnswers({});
                }}
              >
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.title}
                  </option>
                ))}
              </Select>
              <Select
                label={t('auditTemplates.tier')}
                value={tier}
                onChange={(event) => setTier(event.target.value)}
                helperText={t('auditTemplates.tierHint')}
              >
                <option value="">{t('auditTemplates.noTier')}</option>
                {tiers.map((item) => (
                  <option key={item.tier} value={item.tier}>
                    {item.name}
                  </option>
                ))}
              </Select>
              <Select
                label={t('auditTemplates.zone')}
                value={zoneId}
                onChange={(event) => setZoneId(event.target.value)}
                helperText={t('auditTemplates.zoneHint')}
              >
                <option value="">{t('auditTemplates.noZone')}</option>
                {zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.code} - {zone.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
              <div className="text-sm text-blue-700 dark:text-blue-300">{t('auditTemplates.currentScore')}</div>
              <div className="mt-1 text-3xl font-semibold text-blue-700 dark:text-blue-300">{score}%</div>
              <div className="mt-2 text-xs text-blue-700 dark:text-blue-300">
                {t('auditTemplates.scoreHint')}
              </div>
            </div>

            <div className="space-y-3">
              {selectedTemplate?.questions.map((question) => (
                <div key={question.id} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                  <div className="font-medium text-gray-900 dark:text-white">{question.text}</div>
                  {question.type === 'score' && (
                    <div className="mt-3">
                      <input
                        className="w-full"
                        type="range"
                        aria-label={question.text}
                        min="0"
                        max={question.maxScore || 5}
                        value={answers[question.id] || 0}
                        onChange={(event) =>
                          setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                        }
                      />
                      <div className="mt-1 text-xs text-gray-500">
                        {t('common.scoreOutOf', { score: answers[question.id] || 0, max: question.maxScore || 5 })}
                      </div>
                    </div>
                  )}
                  {question.type === 'yes_no' && (
                    <Select
                      className="mt-3"
                      aria-label={question.text}
                      value={answers[question.id] || 'no'}
                      onChange={(event) =>
                        setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                      }
                    >
                      <option value="no">{t('auditTemplates.answerNo')}</option>
                      <option value="yes">{t('auditTemplates.answerYes')}</option>
                    </Select>
                  )}
                  {question.type === 'text' && (
                    <Input
                      className="mt-3"
                      aria-label={question.text}
                      value={answers[question.id] || ''}
                      onChange={(event) =>
                        setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                      }
                    />
                  )}
                </div>
              ))}
            </div>

            <Button disabled={!selectedTemplate || loading} type="submit">
              {t('auditTemplates.submitAudit')}
            </Button>
            {actionMessage && <div className="text-sm text-green-700">{actionMessage}</div>}
          </form>
        </Card>

        <div className="space-y-6">
          <Card title={t('auditTemplates.templateLibrary')}>
            <div className="mb-4 grid gap-3 md:grid-cols-2">
              <Select
                label={t('auditTemplates.industry')}
                value={industryFilter}
                onChange={(event) => setIndustryFilter(event.target.value)}
              >
                <option value="all">{t('auditTemplates.allIndustries')}</option>
                {industries.map((industry) => (
                  <option key={industry} value={industry}>
                    {industry}
                  </option>
                ))}
              </Select>
              <Select
                label={t('auditTemplates.businessNeed')}
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">{t('auditTemplates.allNeeds')}</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category.replace('_', ' ')}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-3">
              {!loading && filteredTemplates.length === 0 && (
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  {t('auditTemplates.noTemplatesMatch')}
                </div>
              )}
              {filteredTemplates.map((template) => (
                <button
                  key={template.id}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    selectedTemplateId === template.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30'
                      : 'border-gray-200 hover:border-blue-200 dark:border-gray-700'
                  }`}
                  type="button"
                  onClick={() => {
                    setSelectedTemplateId(template.id);
                    setAnswers({});
                  }}
                >
                  <div className="font-medium text-gray-900 dark:text-white">{template.title}</div>
                  <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{template.description}</p>
                  <div className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                    {t('auditTemplates.meta', {
                      category: template.category.replace('_', ' '),
                      industry: template.industry || t('auditTemplates.general'),
                      count: template.questions.length,
                    })}
                  </div>
                </button>
              ))}
            </div>
          </Card>

          <Card title={t('auditTemplates.recentRuns')}>
            <div className="space-y-3">
              {!loading && runs.length === 0 && (
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  {t('dashboard.noAuditsYet')}
                </div>
              )}
              {runs.map((run) => {
                const template = templates.find((item) => item.id === run.templateId);
                return (
                  <div key={run.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-gray-900 dark:text-white">
                          {template?.title || t('auditTemplates.auditRun')}
                        </div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">
                          {run.location || t('auditTemplates.noZone')}
                        </div>
                      </div>
                      <div className="text-lg font-semibold text-blue-600">{run.score}%</div>
                    </div>
                    {run.score < PASSING_SCORE && (
                      <Button
                        className="mt-3 border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-950/30"
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() => void raiseFollowUp(run)}
                      >
                        {t('auditTemplates.createCorrectiveTask')}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default AuditTemplatesPage;
