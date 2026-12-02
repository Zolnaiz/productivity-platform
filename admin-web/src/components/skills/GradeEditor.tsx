/**
 * A position's grade (PLAN_V2 M5), under its row on the Skills page: the six factors (1-5), the weighted score and
 * band as they would come out (the same sums as backend jobs.ts, shown before anything is sent), the job family
 * beside its scored neighbours, and "Propose" - which sends it into the approval matrix. While it waits it is
 * read-only; an approved grade can be proposed again to change it.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { PositionNeeds, skillsService } from '../../services/skills.service';
import Button from '../common/Button';

export const GRADE_FACTORS = [
  { key: 'knowledge', weight: 20 },
  { key: 'complexity', weight: 20 },
  { key: 'scope', weight: 20 },
  { key: 'authority', weight: 15 },
  { key: 'experience', weight: 10 },
  { key: 'impact', weight: 15 },
] as const;

export const gradeScore = (factors: Record<string, number>) =>
  Math.round(GRADE_FACTORS.reduce((sum, { key, weight }) => sum + (factors[key] ?? 1) * weight, 0)) / 100;
export const gradeBand = (score: number) => `G${Math.min(5, Math.max(1, Math.floor(score + 0.5)))}`;

interface GradeEditorProps {
  position: PositionNeeds;
  canPropose: boolean;
  onChanged: (positions: PositionNeeds[]) => void;
}

const GradeEditor = ({ position, canPropose, onChanged }: GradeEditorProps) => {
  const { t } = useTranslation();
  const [factors, setFactors] = useState<Record<string, number>>(
    position.gradeFactors ?? Object.fromEntries(GRADE_FACTORS.map(({ key }) => [key, 3])),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const waiting = position.gradeStatus === 'proposed';
  const score = gradeScore(factors);

  const propose = async () => {
    setBusy(true);
    setMessage(null);
    try {
      onChanged(await skillsService.proposeGrade(position.position, factors));
      setMessage({ ok: true, text: t('skills.grade.sent') });
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-3 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800" aria-label={t('skills.grade.title', { position: position.position })}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-gray-900 dark:text-white">{t('skills.grade.heading')}</span>
        <span className="text-gray-700 dark:text-gray-300" data-testid="grade-preview">
          {t('skills.grade.score', { score: score.toFixed(2), band: gradeBand(score) })}
          {position.gradeStatus !== 'none' && <> · {t(`skills.grade.status.${position.gradeStatus}`)}</>}
        </span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {GRADE_FACTORS.map(({ key, weight }) => (
          <label key={key} className="text-gray-700 dark:text-gray-300">
            {t(`skills.grade.factors.${key}`)} ({weight}%)
            <select
              className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-900"
              value={factors[key] ?? 3}
              disabled={!canPropose || waiting || busy}
              onChange={(event) => setFactors({ ...factors, [key]: Number(event.target.value) })}
            >
              {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        ))}
      </div>
      {position.family && position.family.length > 1 && (
        <p className="mt-2 text-gray-700 dark:text-gray-300">
          {t('skills.grade.family', { family: position.jobFamily })}{' '}
          {position.family.map((row) => `${row.position} ${row.gradeBand} (${row.gradeScore?.toFixed(2)})`).join(' · ')}
        </p>
      )}
      {canPropose && !waiting && (
        <Button type="button" size="sm" className="mt-2" disabled={busy} onClick={propose}>
          {t('skills.grade.propose')}
        </Button>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-1 ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
};

export default GradeEditor;
