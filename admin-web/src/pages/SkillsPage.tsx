/**
 * /skills - skills (PLAN_V2 M4), in four tabs over one set of data:
 *   Catalogue      the organisation's skills by group: A core, B technical, C leadership, D strategic
 *   Positions      what each position needs, skill by skill (positions are the titles people carry)
 *   Gaps           where people fall short of their position, and the training needs that adds up to (M8);
 *                  a manager sees everybody, anybody else their own
 *   Who can        find people with a skill at a level or above
 *   Levels         what each employee level Q1-Q5 stands for (M5)
 *   Career         the position I aim for, its requirements met or not, and the promotion request (M7)
 * Each position also carries its job family, description and grade (M5, GradeEditor): proposed by a manager,
 * approved through the approval matrix.
 * An administrator (org:update) changes the catalogue and the positions; the server decides (backend skills.ts).
 * Removing a catalogue skill asks first and leaves everybody's levels as they are.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Input from '../components/common/Input';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';
import { peopleService } from '../services/people.service';
import { CatalogItem, Gaps, LevelStandard, PositionNeeds, Requirement, SkillGroup, skillsService } from '../services/skills.service';
import GradeEditor from '../components/skills/GradeEditor';
import CareerPanel from '../components/skills/CareerPanel';
import PositionsStructure from '../components/skills/PositionsStructure';
import { memberName, TeamUser } from '../types/people.types';

type Tab = 'catalog' | 'positions' | 'structure' | 'gaps' | 'search' | 'levels' | 'career';
const GROUPS: SkillGroup[] = ['A', 'B', 'C', 'D'];
const stars = (level: number) => '★'.repeat(level) + '☆'.repeat(5 - level);

const SkillsPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('org:update');
  const [tab, setTab] = useState<Tab>('catalog');
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [positions, setPositions] = useState<PositionNeeds[]>([]);
  const [gaps, setGaps] = useState<Gaps | null>(null);
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; group: SkillGroup }>({ name: '', group: 'B' });
  const [pendingRemove, setPendingRemove] = useState<CatalogItem | null>(null);
  const [editing, setEditing] = useState<PositionNeeds | null>(null);
  const [query, setQuery] = useState({ skill: '', minLevel: 3 });
  const [found, setFound] = useState<Array<{ userId: string; level: number }> | null>(null);
  const [levels, setLevels] = useState<LevelStandard[]>([]);
  const canGrade = hasPermission('people:update');
  // The job description template (M5): the organisation's headings, or this page's default until it sets its own.
  const [sections, setSections] = useState<string[]>([]);
  const [templateText, setTemplateText] = useState<string | null>(null);
  const defaultSections = t('skills.jobDescription.defaultSections').split('|');
  const templateSections = sections.length ? sections : defaultSections;
  const draftDescription = () => templateSections.map((heading) => `${heading}:\n`).join('\n');

  const fail = useCallback((failure: unknown) => setError(apiErrorMessage(failure, t)), [t]);

  useEffect(() => {
    skillsService.catalog().then(setCatalog).catch(fail);
    skillsService.positions().then(setPositions).catch(fail);
    skillsService.gaps().then(setGaps).catch(() => setGaps({ people: [], needs: [] }));
    peopleService.getMembers().then(setMembers).catch(() => undefined);
    skillsService.levels().then(setLevels).catch(() => undefined);
    skillsService.descriptionTemplate().then((template) => setSections(template.sections)).catch(() => undefined);
  }, [fail]);

  const nameOf = (id: string) => {
    const member = members.find((candidate) => candidate.id === id);
    return member ? memberName(member) : t('requests.someone');
  };
  const byGroup = useMemo(() => GROUPS.map((group) => ({ group, items: catalog.filter((item) => item.group === group) })), [catalog]);

  const run = async <T,>(step: () => Promise<T>, done: (value: T) => void) => {
    setError(null);
    try {
      done(await step());
    } catch (failure) {
      fail(failure);
    }
  };

  const savePosition = (position: PositionNeeds) =>
    run(
      () =>
        skillsService.setPosition(position.position, position.requirements.filter((r) => r.name.trim()), {
          jobFamily: position.jobFamily ?? null,
          description: position.description ?? '',
          minQLevel: position.minQLevel ?? null,
          minYears: position.minYears ?? null,
          minRating: position.minRating ?? null,
          requiredCertificates: (position.requiredCertificates ?? []).map((name) => name.trim()).filter(Boolean),
          requiredTrainings: (position.requiredTrainings ?? []).map((name) => name.trim()).filter(Boolean),
        }),
      (rows) => {
        setPositions(rows);
        setEditing(null);
        skillsService.gaps().then(setGaps).catch(() => undefined);
      },
    );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('skills.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('skills.subtitle')}</p>
      </div>
      <div role="tablist" aria-label={t('skills.title')} className="flex flex-wrap gap-2">
        {(['catalog', 'positions', 'structure', 'gaps', 'search', 'levels', 'career'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
              tab === key ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900' : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'
            }`}
          >
            {t(`skills.tabs.${key}`)}
          </button>
        ))}
      </div>
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'catalog' && (
        <Card>
          <div className="grid gap-4 md:grid-cols-2">
            {byGroup.map(({ group, items }) => (
              <section key={group} aria-label={t(`skills.groups.${group}`)}>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{group} · {t(`skills.groups.${group}`)}</h2>
                <ul className="mt-1 space-y-1 text-sm">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2">
                      <span className="text-gray-800 dark:text-gray-200">{item.name}</span>
                      {canEdit && (
                        <button type="button" className="text-xs text-gray-600 hover:text-red-700 hover:underline dark:text-gray-400" aria-label={t('skills.removeFor', { name: item.name })} onClick={() => setPendingRemove(item)}>
                          {t('skills.remove')}
                        </button>
                      )}
                    </li>
                  ))}
                  {!items.length && <li className="text-gray-600 dark:text-gray-400">{t('skills.none')}</li>}
                </ul>
              </section>
            ))}
          </div>
          {canEdit && (
            <form
              className="mt-4 flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.name.trim()) run(() => skillsService.addToCatalog(draft), (rows) => { setCatalog(rows); setDraft({ ...draft, name: '' }); });
              }}
            >
              <Input label={t('skills.name')} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <label className="text-sm text-gray-700 dark:text-gray-300">
                {t('skills.group')}
                <select className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value as SkillGroup })}>
                  {GROUPS.map((group) => (
                    <option key={group} value={group}>{group} · {t(`skills.groups.${group}`)}</option>
                  ))}
                </select>
              </label>
              <Button type="submit">{t('skills.add')}</Button>
            </form>
          )}
        </Card>
      )}

      {tab === 'positions' && (
        <Card>
          <datalist id="skill-catalog">
            {catalog.map((item) => <option key={item.id} value={item.name} />)}
          </datalist>
          <ul className="space-y-3">
            {positions.map((row) =>
              editing?.position === row.position ? (
                <li key={row.position} className="rounded-lg border border-blue-300 p-3 dark:border-blue-800">
                  <div className="font-medium text-gray-900 dark:text-white">{row.position}</div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <Input label={t('skills.jobFamily')} value={editing.jobFamily ?? ''} onChange={(e) => setEditing({ ...editing, jobFamily: e.target.value })} />
                  </div>
                  {/* The description, written under the template's headings; an empty one can start from them. */}
                  <label className="mt-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('skills.description')}
                    <textarea
                      className="mt-1 w-full rounded-md border border-gray-300 p-2 text-sm dark:border-gray-600 dark:bg-gray-800"
                      rows={6}
                      value={editing.description ?? ''}
                      onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    />
                  </label>
                  {!(editing.description ?? '').trim() && (
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ ...editing, description: draftDescription() })}>
                      {t('skills.jobDescription.start')}
                    </Button>
                  )}
                  {/* What a promotion into this position asks besides skills (M7). */}
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <Input label={t('skills.minQLevel')} type="number" min={1} max={5} value={editing.minQLevel ?? ''} onChange={(e) => setEditing({ ...editing, minQLevel: e.target.value === '' ? null : Number(e.target.value) })} />
                    <Input label={t('skills.minYears')} type="number" min={0} max={50} value={editing.minYears ?? ''} onChange={(e) => setEditing({ ...editing, minYears: e.target.value === '' ? null : Number(e.target.value) })} />
                    <Input label={t('skills.minRating')} type="number" min={1} max={5} value={editing.minRating ?? ''} onChange={(e) => setEditing({ ...editing, minRating: e.target.value === '' ? null : Number(e.target.value) })} />
                  </div>
                  {/* Certificates the promotion asks for, by name, comma separated; matched to people's certificates. */}
                  <div className="mt-2">
                    <Input
                      label={t('skills.requiredCertificates')}
                      value={(editing.requiredCertificates ?? []).join(', ')}
                      onChange={(e) => setEditing({ ...editing, requiredCertificates: e.target.value.split(',').map((name) => name.trimStart()) })}
                    />
                  </div>
                  {/* Trainings the promotion asks for, finished and verified; matched to people's formal development goals. */}
                  <div className="mt-2">
                    <Input
                      label={t('skills.requiredTrainings')}
                      value={(editing.requiredTrainings ?? []).join(', ')}
                      onChange={(e) => setEditing({ ...editing, requiredTrainings: e.target.value.split(',').map((name) => name.trimStart()) })}
                    />
                  </div>
                  {editing.requirements.map((requirement, index) => (
                    <div key={index} className="mt-2 flex items-center gap-2">
                      <input
                        list="skill-catalog"
                        className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                        aria-label={t('skills.name')}
                        value={requirement.name}
                        onChange={(e) => setEditing({ ...editing, requirements: editing.requirements.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)) })}
                      />
                      <select
                        className="rounded-md border border-gray-300 px-1 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                        aria-label={t('skills.level')}
                        value={requirement.level}
                        onChange={(e) => setEditing({ ...editing, requirements: editing.requirements.map((r, i) => (i === index ? { ...r, level: Number(e.target.value) } : r)) })}
                      >
                        {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{t(`people.skillLevels.${level}`)}</option>)}
                      </select>
                      <button type="button" className="text-xs text-gray-600 hover:text-red-700" aria-label={t('skills.removeFor', { name: requirement.name })} onClick={() => setEditing({ ...editing, requirements: editing.requirements.filter((_, i) => i !== index) })}>✕</button>
                    </div>
                  ))}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ ...editing, requirements: [...editing.requirements, { name: '', level: 3 } as Requirement] })}>
                      {t('skills.addRequirement')}
                    </Button>
                    <Button type="button" size="sm" onClick={() => savePosition(editing)}>{t('common.save')}</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
                  </div>
                </li>
              ) : (
                <li key={row.position} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div>
                    <div className="font-medium text-gray-900 dark:text-white">
                      {row.position}
                      {row.gradeBand && <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">{row.gradeBand}</span>}
                      {row.jobFamily && <span className="ml-2 text-xs font-normal text-gray-600 dark:text-gray-400">{row.jobFamily}</span>}
                    </div>
                    {row.description && <p className="whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{row.description}</p>}
                    {sections.length > 0 && !!row.missingSections?.length && (
                      <p className="text-xs text-amber-800 dark:text-amber-300">{t('skills.jobDescription.missing', { list: row.missingSections.join(', ') })}</p>
                    )}
                    <div className="text-sm text-gray-700 dark:text-gray-300">
                      {row.requirements.length ? row.requirements.map((r) => `${r.name} ${r.level}/5`).join(' · ') : t('skills.noRequirements')}
                    </div>
                    {(canGrade || row.gradeStatus !== 'none') && (
                      <GradeEditor key={`${row.position}-${row.gradeStatus}`} position={row} canPropose={canGrade} onChanged={setPositions} />
                    )}
                  </div>
                  {canEdit && (
                    // Everything the position has, so saving keeps what was not changed (family, description, limits).
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ ...row, requirements: row.requirements.map((r) => ({ ...r })) })}>
                      {t('skills.edit')}
                    </Button>
                  )}
                </li>
              ),
            )}
            {!positions.length && <li className="text-sm text-gray-600 dark:text-gray-400">{t('skills.noPositions')}</li>}
          </ul>
          {canEdit && (
            <section className="mt-6 border-t border-gray-200 pt-4 dark:border-gray-700" data-testid="description-template">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('skills.jobDescription.title')}</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">{t('skills.jobDescription.hint')}</p>
              <textarea
                className="mt-2 w-full max-w-md rounded-md border border-gray-300 p-2 text-sm dark:border-gray-600 dark:bg-gray-800"
                rows={6}
                aria-label={t('skills.jobDescription.title')}
                value={templateText ?? templateSections.join('\n')}
                onChange={(e) => setTemplateText(e.target.value)}
              />
              <div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    run(
                      () => skillsService.setDescriptionTemplate((templateText ?? templateSections.join('\n')).split('\n')),
                      (saved) => {
                        setSections(saved.sections);
                        setTemplateText(null);
                        skillsService.positions().then(setPositions).catch(fail);
                      },
                    )
                  }
                >
                  {t('skills.jobDescription.save')}
                </Button>
              </div>
            </section>
          )}
        </Card>
      )}

      {tab === 'gaps' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title={t('skills.trainingNeeds')} subtitle={t('skills.trainingNeedsHint')}>
            <ul className="space-y-1 text-sm" data-testid="training-needs">
              {gaps?.needs.map((need) => (
                <li key={need.name} className="flex justify-between gap-2">
                  <span className="text-gray-800 dark:text-gray-200">{need.name}</span>
                  <span className="tabular-nums text-gray-700 dark:text-gray-300">{t('skills.peopleShort', { count: need.people.length })}</span>
                </li>
              ))}
              {gaps && !gaps.needs.length && <li className="text-gray-600 dark:text-gray-400">{t('skills.noGaps')}</li>}
            </ul>
          </Card>
          <Card title={t('skills.gapsTitle')} className="lg:col-span-2">
            <ul className="space-y-2 text-sm">
              {gaps?.people.filter((person) => person.gaps.length).map((person) => (
                <li key={person.userId} className="rounded-lg border border-gray-200 p-2 dark:border-gray-700">
                  <div className="font-medium text-gray-900 dark:text-white">{nameOf(person.userId)} <span className="font-normal text-gray-600 dark:text-gray-400">· {person.position}</span></div>
                  <div className="text-gray-700 dark:text-gray-300">
                    {person.gaps.map((gap) => t('skills.gapLine', { name: gap.name, current: gap.current, required: gap.required })).join(' · ')}
                  </div>
                </li>
              ))}
              {gaps && !gaps.people.some((person) => person.gaps.length) && <li className="text-gray-600 dark:text-gray-400">{t('skills.noGaps')}</li>}
            </ul>
          </Card>
        </div>
      )}

      {tab === 'search' && (
        <Card>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (query.skill.trim()) run(() => skillsService.search(query.skill, query.minLevel), setFound);
            }}
          >
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('skills.name')}
              <input list="skill-catalog-search" className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={query.skill} onChange={(e) => setQuery({ ...query, skill: e.target.value })} />
            </label>
            <datalist id="skill-catalog-search">
              {catalog.map((item) => <option key={item.id} value={item.name} />)}
            </datalist>
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('skills.atLeast')}
              <select className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={query.minLevel} onChange={(e) => setQuery({ ...query, minLevel: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{t(`people.skillLevels.${level}`)}</option>)}
              </select>
            </label>
            <Button type="submit">{t('skills.find')}</Button>
          </form>
          {found && (
            <ul className="mt-4 space-y-1 text-sm" data-testid="skill-search-results">
              {found.map((row) => (
                <li key={row.userId} className="flex justify-between gap-2">
                  <span className="text-gray-800 dark:text-gray-200">{nameOf(row.userId)}</span>
                  <span className="text-amber-600" aria-label={t('people.skillLevel', { level: row.level })}>{stars(row.level)}</span>
                </li>
              ))}
              {!found.length && <li className="text-gray-600 dark:text-gray-400">{t('skills.nobody')}</li>}
            </ul>
          )}
        </Card>
      )}

      {tab === 'structure' && <PositionsStructure members={members} />}

      {tab === 'career' && (
        <Card>
          <CareerPanel positions={positions} />
        </Card>
      )}

      {tab === 'levels' && (
        <Card subtitle={t('skills.levelsHint')}>
          <div className="space-y-4">
            {levels.map((level, index) => (
              <fieldset key={level.level} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                <legend className="px-1 font-medium text-gray-900 dark:text-white">Q{level.level}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['title', 'knowledge', 'duties', 'authority', 'responsibility'] as const).map((field) => (
                    <Input
                      key={field}
                      label={t(`skills.levelFields.${field}`)}
                      value={level[field]}
                      disabled={!canEdit}
                      onChange={(e) => setLevels(levels.map((row, i) => (i === index ? { ...row, [field]: e.target.value } : row)))}
                    />
                  ))}
                </div>
              </fieldset>
            ))}
            {canEdit && <Button type="button" onClick={() => run(() => skillsService.setLevels(levels), setLevels)}>{t('common.save')}</Button>}
          </div>
        </Card>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingRemove)}
        title={t('skills.removeTitle')}
        message={<><strong className="text-gray-900 dark:text-white">{pendingRemove?.name}</strong> {t('skills.removeWarning')}</>}
        confirmLabel={t('skills.remove')}
        destructive
        onConfirm={() => {
          const item = pendingRemove;
          setPendingRemove(null);
          if (item) run(() => skillsService.removeFromCatalog(item.id), setCatalog);
        }}
        onCancel={() => setPendingRemove(null)}
      />
    </div>
  );
};

export default SkillsPage;
