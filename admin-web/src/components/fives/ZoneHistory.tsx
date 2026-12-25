/**
 * Timeline of a zone: audits, scores and red tags over time.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { auditBandFor, auditBandText } from '../charts/palette';
import { apiErrorMessage } from '../../i18n/apiError';
import { operationsService } from '../../services/operations.service';
import { AuditRun, AuditTemplate } from '../../types/operations.types';
import { FiveSZone } from '../../types/fiveS.types';
import PhotoEvidence from '../common/PhotoEvidence';
import { scrollArea } from '../common/scrollArea';
import { fellShort } from './auditAnswers';

interface ZoneHistoryProps {
  zone: FiveSZone;
}

/** How many past audits to list. Older ones are in the audit register. */
const RECENT_LIMIT = 5;

const formatDate = (value?: string) => (value ? value.slice(0, 10) : '-');

/**
 * How a zone has actually been scoring.
 *
 * Audit runs reference the zone they scored, so this history exists for the
 * first time. It is deliberately not a chart: a zone typically has a handful
 * of audits, and a trend line drawn through three points suggests a precision
 * the data does not have. A baseline, a latest, and the dates in between say
 * more.
 */
const ZoneHistory: React.FC<ZoneHistoryProps> = ({ zone }) => {
  const { t } = useTranslation();
  const [runs, setRuns] = useState<AuditRun[]>([]);
  /** The checklists, for the words of the questions a photograph is of. */
  const [templates, setTemplates] = useState<AuditTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);

    operationsService
      .getAuditRuns(zone.id)
      .then((items) => {
        if (active) {
          setRuns(items);
          setError(null);
        }
      })
      .catch((loadError) => {
        if (active) setError(apiErrorMessage(loadError, t));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [zone.id, t]);

  useEffect(() => {
    let active = true;

    operationsService
      .getAuditTemplates()
      .then((items) => {
        if (active) setTemplates(items);
      })
      .catch(() => {
        // Without them the run's photographs still show, just not by question.
      });

    return () => {
      active = false;
    };
  }, []);

  /*
    The questions the latest check fell short on, each with its own
    photographs: of twelve answers, the one a picture has to explain.
  */
  const latestRun = runs[0];
  const questions = templates.find((template) => template.id === latestRun?.templateId)?.questions ?? [];
  const shortfalls = questions.filter((question) => {
    const answer = latestRun?.answers?.find((item) => item.questionId === question.id);
    return !answer?.notApplicable && fellShort(question, answer?.value);
  });

  const openTags = (zone.redTags || []).filter(
    (redTag) => !redTag.closedAt && (redTag.status === 'open' || redTag.status === 'review'),
  ).length;

  const latest = zone.lastAuditScore;
  const baseline = zone.baselineScore;
  // Only meaningful once a zone has been audited more than once.
  const delta = latest !== undefined && baseline !== undefined ? latest - baseline : undefined;

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div className="text-sm font-medium text-gray-900 dark:text-white">{t('zoneHistory.title')}</div>

      {latest === undefined ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('zoneHistory.neverAudited')}</p>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <div>
            <div className="text-xs uppercase tracking-wide text-gray-500">{t('zoneHistory.latest')}</div>
            <div
              className={`text-2xl font-semibold tabular-nums ${auditBandText[auditBandFor(latest)]}`}
            >
              {latest}%
            </div>
            <div className="text-xs text-gray-500">{formatDate(zone.lastAuditAt)}</div>
          </div>

          {baseline !== undefined && (
            <div>
              <div className="text-xs uppercase tracking-wide text-gray-500">
                {t('zoneHistory.baseline')}
              </div>
              <div className="text-2xl font-semibold tabular-nums text-gray-600 dark:text-gray-300">
                {baseline}%
              </div>
              <div className="text-xs text-gray-500">{formatDate(zone.baselineAt)}</div>
            </div>
          )}

          {delta !== undefined && delta !== 0 && (
            <div className="text-sm text-gray-600 dark:text-gray-300">
              {/* The sign is spelled out, so the direction does not depend on
                  noticing a colour or an arrow glyph. */}
              {delta > 0
                ? t('zoneHistory.improved', { points: delta })
                : t('zoneHistory.declined', { points: Math.abs(delta) })}
            </div>
          )}
        </div>
      )}

      <div className="text-sm text-gray-600 dark:text-gray-300">
        {t('zoneHistory.openFindings', { count: openTags })}
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {!error && !loading && runs.length > 0 && (
        <div className={scrollArea} tabIndex={0}>
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{t('zoneHistory.tableCaption', { zone: zone.name })}</caption>
            <thead className="border-b text-gray-500 dark:border-gray-700">
              <tr>
                <th scope="col" className="py-1 font-medium">
                  {t('zoneHistory.date')}
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {t('zoneHistory.score')}
                </th>
                {/*
                  Which drawing it was walked against. A plan changes — walls
                  move, areas merge — so a score three months old read against
                  today's drawing cannot say whether an area improved or was
                  simply redrawn.
                */}
                <th scope="col" className="py-1 text-right font-medium">
                  {t('zoneHistory.plan')}
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.slice(0, RECENT_LIMIT).map((run) => (
                <tr key={run.id} className="border-b last:border-0 dark:border-gray-700">
                  <td className="py-1 text-gray-600 dark:text-gray-300">{formatDate(run.createdAt)}</td>
                  <td className="py-1 text-right tabular-nums text-gray-900 dark:text-white">
                    {run.score}%
                  </td>
                  <td className="py-1 text-right tabular-nums text-gray-500 dark:text-gray-400">
                    {run.layoutVersionOn ? formatDate(run.layoutVersionOn) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/*
        What the last check actually saw. A photograph taken on a phone in the
        area had nowhere to be looked at, which makes taking it pointless — and
        a score without a picture beside it stays an opinion.
      */}
      {!error && !loading && runs.length > 0 && (
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            {t('zoneHistory.evidence')}
          </div>
          <PhotoEvidence
            ownerType="audit_run"
            ownerId={runs[0].id}
            kinds={['evidence']}
            label={t('zoneHistory.evidence')}
            // Once the questions are known, the ones below take their own
            // photographs and this panel keeps the check as a whole.
            part={shortfalls.length ? null : undefined}
          />
          {shortfalls.map((question) => (
            <div key={question.id} className="mt-3">
              <div className="mb-1 text-xs text-gray-600 dark:text-gray-300">
                {t('zoneHistory.shortfallEvidence', { question: question.text })}
              </div>
              <PhotoEvidence
                ownerType="audit_run"
                ownerId={runs[0].id}
                kinds={['evidence']}
                label={question.text}
                part={question.id}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ZoneHistory;
