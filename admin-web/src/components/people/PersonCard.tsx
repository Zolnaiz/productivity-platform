/**
 * A person's card (PLAN_V2 M4), drawn like a work badge crossed with a game character card: photo or initials,
 * name, position, badge number, level with the points to the next one, department and team, top skills as stars,
 * open projects, and - only when the server sent them - workload against their own capacity, work pressure and
 * their own feeling, shown apart so the two kinds of "stress" are never read as one (PLAN_V2 M12).
 *
 * Used on the organisation map, in its list, and on the home page. `compact` draws the small chip the map puts
 * in a room; clicking a chip opens the full card.
 */
import { useTranslation } from 'react-i18next';
import { PersonCard as Card } from '../../services/org.service';

const tones = ['from-sky-500 to-indigo-600', 'from-emerald-500 to-teal-600', 'from-amber-500 to-orange-600', 'from-fuchsia-500 to-purple-600', 'from-rose-500 to-red-600'];

/** A department keeps its colour on every card: the same name always picks the same tone. */
export const toneOf = (key: string | undefined) =>
  tones[[...(key ?? '')].reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length];

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';

const levelTone: Record<string, string> = {
  free: 'bg-emerald-500',
  busy: 'bg-amber-500',
  over: 'bg-red-600',
};

export const Avatar = ({ card, size = 'md' }: { card: Card; size?: 'sm' | 'md' }) => {
  const box = size === 'sm' ? 'h-8 w-8 text-xs' : 'h-16 w-16 text-xl';
  return card.photoUrl ? (
    <img src={card.photoUrl} alt="" className={`${box} rounded-full border-2 border-white object-cover`} />
  ) : (
    <span
      aria-hidden="true"
      className={`${box} inline-flex items-center justify-center rounded-full border-2 border-white bg-gradient-to-br ${toneOf(
        card.department?.name,
      )} font-bold text-white`}
    >
      {initialsOf(card.name)}
    </span>
  );
};

/** Five boxes, filled up to the score: the work pressure meter. */
const Meter = ({ score, label }: { score: number; label: string }) => (
  <div className="flex items-center gap-1" role="meter" aria-valuemin={1} aria-valuemax={5} aria-valuenow={score} aria-label={label}>
    {[1, 2, 3, 4, 5].map((step) => (
      <span
        key={step}
        className={`h-2.5 w-5 rounded-sm ${
          step <= score ? (score >= 4 ? 'bg-red-600' : score === 3 ? 'bg-amber-500' : 'bg-emerald-500') : 'bg-gray-200 dark:bg-gray-700'
        }`}
      />
    ))}
  </div>
);

const feelingFace = ['', '😞', '🙁', '😐', '🙂', '😄'];

interface PersonCardProps {
  card: Card;
  compact?: boolean;
  onOpen?: (card: Card) => void;
}

const PersonCard = ({ card, compact, onOpen }: PersonCardProps) => {
  const { t } = useTranslation();
  const load = card.workload;

  if (compact) {
    return (
      <button
        type="button"
        data-testid={`person-${card.userId}`}
        onClick={() => onOpen?.(card)}
        title={card.name}
        className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-left text-xs hover:border-blue-400 dark:border-gray-700 dark:bg-gray-900"
      >
        <Avatar card={card} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-gray-900 dark:text-white">{card.name}</span>
          <span className="block text-gray-500">{t('people.levelShort', { level: card.level })}</span>
        </span>
        {load && <span aria-label={t(`people.load.${load.pressure.level}`)} className={`h-2.5 w-2.5 shrink-0 rounded-full ${levelTone[load.pressure.level]}`} />}
      </button>
    );
  }

  const toNext = Math.max(card.nextLevelAt - card.levelStartsAt, 1);
  const earned = Math.min(Math.max(card.xp - card.levelStartsAt, 0), toNext);

  return (
    <article
      aria-label={t('people.cardOf', { name: card.name })}
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900"
    >
      <header className={`relative bg-gradient-to-br ${toneOf(card.department?.name)} px-4 pb-10 pt-3 text-white`}>
        <div className="flex items-center justify-between text-xs uppercase tracking-wide opacity-90">
          <span>{card.department?.name ?? t('people.noDepartment')}</span>
          <span className="tabular-nums">{card.employeeNumber ?? ''}</span>
        </div>
        <span className="absolute right-3 top-8 flex gap-1">
          {card.qLevel ? <span className="rounded-full bg-white/95 px-2 py-1 text-sm font-bold text-indigo-900 shadow">Q{card.qLevel}</span> : null}
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-sm font-bold text-gray-900 shadow">{t('people.levelShort', { level: card.level })}</span>
        </span>
      </header>
      <div className="relative -mt-8 px-4 pb-4">
        <Avatar card={card} />
        <h3 className="mt-2 text-lg font-semibold text-gray-900 dark:text-white">{card.name}</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {card.position ?? t(`roles.${card.role}`, { defaultValue: card.role })}
          {card.team && <> · {card.team.name}</>}
          {card.age !== null && <> · {t('people.age', { age: card.age })}</>}
        </p>

        <div className="mt-3">
          <div className="flex justify-between text-xs text-gray-500">
            <span>{t('people.xp', { xp: card.xp })}</span>
            <span>{t('people.toNext', { points: card.nextLevelAt - card.xp })}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
            <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${Math.round((earned / toNext) * 100)}%` }} />
          </div>
        </div>

        {card.skills.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm" aria-label={t('people.skills')}>
            {card.skills.slice(0, 5).map((skill) => (
              <li key={skill.name} className="flex items-center justify-between gap-2">
                <span className="truncate text-gray-800 dark:text-gray-200">{skill.name}</span>
                <span className="text-amber-500" aria-label={t('people.skillLevel', { level: skill.level })}>
                  {'★'.repeat(skill.level)}
                  <span className="text-gray-300 dark:text-gray-600">{'★'.repeat(5 - skill.level)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {load && (
          <section className="mt-3 rounded-lg bg-gray-50 p-2 text-xs dark:bg-gray-800" aria-label={t('people.workload')}>
            <div className="flex justify-between">
              <span className="font-medium text-gray-700 dark:text-gray-200">{t('people.workload')}</span>
              <span className="tabular-nums text-gray-600 dark:text-gray-300">
                {t('people.hoursOf', { hours: load.hours, capacity: load.capacity })}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-gray-200 dark:bg-gray-700" aria-hidden="true">
              <div className={`h-2 rounded-full ${levelTone[load.pressure.level]}`} style={{ width: `${Math.min(load.pressure.percent ?? 100, 100)}%` }} />
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-gray-600 dark:text-gray-300">{t('people.pressure')}</span>
              <Meter score={load.pressure.score} label={t('people.pressureOf', { score: load.pressure.score })} />
            </div>
            {load.overdue > 0 && <p className="mt-1 text-red-600 dark:text-red-400">{t('people.overdue', { count: load.overdue })}</p>}
          </section>
        )}

        {card.feeling && (
          <p className="mt-2 text-xs text-gray-600 dark:text-gray-300" aria-label={t('people.feelingOf', { value: card.feeling.value })}>
            <span className="mr-1 text-base" aria-hidden="true">{feelingFace[card.feeling.value]}</span>
            {t('people.feeling')} {card.feeling.value}/5
          </p>
        )}

        {card.projects.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {card.projects.map((project) => (
              <span key={project.id} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                {project.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
};

export default PersonCard;
