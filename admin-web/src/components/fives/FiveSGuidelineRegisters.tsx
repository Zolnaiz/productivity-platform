/**
 * 5S guideline registers (sort, set, shine, standardise, sustain): the organisation's written standards, their
 * items and tasks, edited by administrators.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  Download,
  FileText,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Card from '../common/Card';
import ConfirmDialog from '../common/ConfirmDialog';
import { fiveSGuidelineService } from '../../services/fiveSGuideline.service';
import { errorCodeOf } from '../../i18n/apiError';
import { operationsService } from '../../services/operations.service';
import { WorkTask } from '../../types/operations.types';
import { useAuth } from '../../contexts/AuthContext';
import FiveSStandardEditor from './FiveSStandardEditor';
import { ImplementationCards, ImprovementRegister, fieldClass } from './FiveSRegisterTables';
import {
  FiveSAssessmentScore,
  FiveSGuidelineContent,
  FiveSChecklistProgress,
  FiveSGuidelineState,
  FiveSImplementationCard,
  FiveSImprovementRecord,
} from '../../types/fiveS.types';
import { CsvCell, downloadCsv as saveCsv } from '../../utils/csvFile';



/*
  The standard this page is read against — the cadence, the labelling rules,
  the assessment criteria, the checklists — used to be a hundred Mongolian
  strings here. They are one organization's 5S standard rather than the
  product's copy, so they now come from that organization's own register. See
  `backend/src/operations/five-s-guideline-content.ts` for what a new one is
  created with.
*/
/** A register as a CSV file: its headings, then its rows (utils/csvFile). */
const downloadCsv = (filename: string, headers: string[], rows: CsvCell[][]) => saveCsv(filename, [headers, ...rows]);

/** Which row the trash icon was clicked on, and which register it belongs to. */
type PendingRemoval = { kind: 'improvement' | 'implementationCard'; id: string };

const emptyContent: FiveSGuidelineContent = {
  operatingCadence: [],
  labelStandards: [],
  assessmentCriteria: [],
  publicChecklistGroups: [],
  maxScore: 0,
};

const emptyState: FiveSGuidelineState = {
  improvements: [],
  implementationCards: [],
  assessmentScores: [],
  checklistProgress: [],
  updatedAt: '',
};

const FiveSGuidelineRegisters: React.FC = () => {
  const { t } = useTranslation();
  /*
    Rewriting what everybody is judged against is an administrator's act, and
    the page asks the server's own table rather than guessing from a role.
  */
  const { hasPermission } = useAuth();
  /*
    The registers are the organization's now rather than this browser's, so
    they are fetched rather than read out of storage. Empty until they arrive:
    showing the demo's sample rows for a moment would put somebody else's
    finding in front of a reader as though it were theirs.
  */
  const [state, setState] = useState<FiveSGuidelineState>(emptyState);
  /*
    What saving needs and rendering does not: the records as they stand this
    instant, the version of the register they were made to, the changes not
    yet saved, and the saves in order - one at a time, so a save never races
    the one before it.
  */
  const stateRef = useRef<FiveSGuidelineState>(emptyState);
  const versionRef = useRef<string | undefined>(undefined);
  const pendingRef = useRef<Array<(current: FiveSGuidelineState) => FiveSGuidelineState>>([]);
  const savesRef = useRef<Promise<void>>(Promise.resolve());
  /*
    Nothing is added before the register has arrived: a row added to the
    empty page and saved was then replaced by the register as it loaded, and
    the row was gone.
  */
  const [loaded, setLoaded] = useState(false);
  // The same, for the refresh on returning to the tab, which reads it after the fact.
  const loadedRef = useRef(false);
  loadedRef.current = loaded;
  const [content, setContent] = useState<FiveSGuidelineContent>(emptyContent);
  const [actionMessage, setActionMessage] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null);
  /*
    The work raised from each improvement, by the record's id. An action plan
    written in a register and given to nobody is a wish; as a task it has an
    owner, a date and a place on the progress board.
  */
  const [improvementTasks, setImprovementTasks] = useState<Map<string, WorkTask>>(new Map());
  /** The registers are read by everybody and written by whoever works to them. */
  const canEdit = hasPermission('guidelines:update');
  const canReadTasks = hasPermission('tasks:read');
  const canRaiseTasks = hasPermission('tasks:create');

  /*
    Read on arrival, and again whenever the tab comes back into view. The
    server moves a record on by itself - finishing its task sends it to
    management review - and a page left open from before would otherwise
    write the old status back with its next keystroke.
  */
  useEffect(() => {
    let active = true;

    const refresh = () => {
      void fiveSGuidelineService
        .getRegister()
        .then((register) => {
          // Not over a change still on its way: the save brings it back.
          if (!active || pendingRef.current.length) return;
          setContent(register.content);
          stateRef.current = register.records;
          versionRef.current = register.version;
          setState(register.records);
          setLoaded(true);
        })
        .catch(() => {
          // Left unsaid, the page sat empty with its add buttons asleep and
          // nothing to say why. A copy already shown stays as it was.
          if (active && !loadedRef.current) setActionMessage(t('fiveSRegisters.loadFailed'));
        });

      if (!canReadTasks) return;
      operationsService
        .getTasks()
        .then((tasks) => {
          if (!active) return;
          const raised = tasks.filter((task) => task.sourceType === 'five_s_improvement' && task.sourceId);
          // Finished ones first, so an open task raised again after them wins.
          raised.sort((a, b) => Number(a.status !== 'done') - Number(b.status !== 'done'));
          setImprovementTasks(new Map(raised.map((task) => [task.sourceId as string, task])));
        })
        .catch(() => {
          // The register stands without them; the button is still offered.
        });
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };

    refresh();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [canReadTasks]);

  const scoreById = useMemo(
    () => new Map(state.assessmentScores.map((score) => [score.id, score])),
    [state.assessmentScores],
  );

  const checklistById = useMemo(
    () => new Map(state.checklistProgress.map((item) => [item.id, item])),
    [state.checklistProgress],
  );

  /*
    The criteria the standard has now. A score is kept when its criterion is
    taken out of the standard (it may come back), so summing every stored score
    counted ones nobody could see and pushed the total past the maximum.
  */
  const assessmentTotal = useMemo(
    () => content.assessmentCriteria.reduce((total, criterion) => total + Number(scoreById.get(criterion.id)?.score || 0), 0),
    [content.assessmentCriteria, scoreById],
  );

  const assessmentPercent = Math.min(100, Math.round((assessmentTotal / (content.maxScore || 1)) * 100));

  const checklistItems = content.publicChecklistGroups.flatMap((group) =>
    group.items.map((item, index) => ({ id: `${group.code}-${index + 1}`, group: group.title, item })),
  );

  const checklistDone = checklistItems.filter((item) => checklistById.get(item.id)?.done).length;
  const checklistPercent = checklistItems.length ? Math.round((checklistDone / checklistItems.length) * 100) : 0;

  /**
   * Shows the change at once and sends it afterwards.
   *
   * Typing into a register that waits for a round trip before showing the
   * character is a register nobody types into. The save is what makes it the
   * organization's; the screen is not made to wait for it, and the service
   * keeps a local copy if it fails.
   */
  const updateState = (build: (current: FiveSGuidelineState) => FiveSGuidelineState) => {
    const next = build(stateRef.current);

    stateRef.current = next;
    pendingRef.current.push(build);
    setState(next);
    savesRef.current = savesRef.current.then(persist).catch(() => undefined);
  };

  /**
   * Sends what has changed. When somebody else saved the register first, the
   * changes made here are put on top of theirs - each is a change to one row,
   * so re-applying it keeps both people's work - and sent again.
   */
  const persist = async () => {
    if (!pendingRef.current.length) return;
    const sending = pendingRef.current;
    pendingRef.current = [];

    try {
      const saved = await fiveSGuidelineService.saveState(stateRef.current, versionRef.current);
      versionRef.current = saved.version ?? versionRef.current;
    } catch (error) {
      if (errorCodeOf(error) !== 'REGISTER_CHANGED') throw error;

      const fresh = await fiveSGuidelineService.getRegister();
      const rebased = [...sending, ...pendingRef.current].reduce((records, build) => build(records), fresh.records);
      pendingRef.current = [];
      stateRef.current = rebased;
      versionRef.current = fresh.version;
      setContent(fresh.content);
      setState(rebased);

      const saved = await fiveSGuidelineService.saveState(rebased, versionRef.current);
      versionRef.current = saved.version ?? versionRef.current;
      setActionMessage(t('fiveSRegisters.mergedWithNewer'));
    }
  };

  const addImprovement = () => {
    // Made once, outside the change: a change may be applied again on top of
    // somebody else's save, and must add the same row when it is.
    const record = fiveSGuidelineService.createImprovementRecord();
    updateState((current) => ({
      ...current,
      improvements: [...current.improvements, record],
    }));
    setActionMessage(t('fiveSRegisters.improvementAdded'));
  };

  const updateImprovement = (id: string, patch: Partial<FiveSImprovementRecord>) => {
    updateState((current) => ({
      ...current,
      improvements: current.improvements.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const raiseImprovementTask = async (item: FiveSImprovementRecord) => {
    try {
      const task = await operationsService.createTask({
        title: t('fiveSRegisters.improvementTaskTitle', {
          area: item.area.trim() || t('fiveSRegisters.improvementNoArea'),
        }),
        // Their own words: what the team decided to do about it.
        description: item.actionPlan.trim() || item.teamDecision.trim() || item.symptomLoss.trim() || undefined,
        sourceType: 'five_s_improvement',
        sourceId: item.id,
        status: 'todo',
        priority: 'medium',
      });
      setImprovementTasks((current) => new Map(current).set(item.id, task));
      if (item.status === 'open') updateImprovement(item.id, { status: 'in_progress' });
      setActionMessage(t('fiveSRegisters.improvementTaskRaised'));
    } catch {
      setActionMessage(t('fiveSRegisters.improvementTaskFailed'));
    }
  };

  const removeImprovement = (id: string) => {
    updateState((current) => ({
      ...current,
      improvements: current.improvements.filter((item) => item.id !== id),
    }));
    setActionMessage(t('fiveSRegisters.improvementRemoved'));
  };

  const addImplementationCard = () => {
    const card = fiveSGuidelineService.createImplementationCard();
    updateState((current) => ({
      ...current,
      implementationCards: [...current.implementationCards, card],
    }));
    setActionMessage(t('fiveSRegisters.cardAdded'));
  };

  const updateImplementationCard = (id: string, patch: Partial<FiveSImplementationCard>) => {
    updateState((current) => ({
      ...current,
      implementationCards: current.implementationCards.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const removeImplementationCard = (id: string) => {
    updateState((current) => ({
      ...current,
      implementationCards: current.implementationCards.filter((item) => item.id !== id),
    }));
    setActionMessage(t('fiveSRegisters.cardRemoved'));
  };

  // A row is written to storage the moment it changes and there is no undo
  // here, unlike the canvas — so a typed-in record is confirmed before it goes.
  const confirmRemoval = () => {
    if (!pendingRemoval) return;

    if (pendingRemoval.kind === 'improvement') {
      removeImprovement(pendingRemoval.id);
    } else {
      removeImplementationCard(pendingRemoval.id);
    }

    setPendingRemoval(null);
  };

  const updateAssessmentScore = (id: string, patch: Partial<FiveSAssessmentScore>) => {
    updateState((current) => {
      const existing = current.assessmentScores.find((item) => item.id === id);
      const nextScore: FiveSAssessmentScore = {
        id,
        score: 0,
        note: '',
        ...existing,
        ...patch,
      };

      return {
        ...current,
        assessmentScores: existing
          ? current.assessmentScores.map((item) => (item.id === id ? nextScore : item))
          : [...current.assessmentScores, nextScore],
      };
    });
  };

  const updateChecklistProgress = (id: string, patch: Partial<FiveSChecklistProgress>) => {
    updateState((current) => {
      const existing = current.checklistProgress.find((item) => item.id === id);
      const nextItem: FiveSChecklistProgress = {
        id,
        done: false,
        note: '',
        ...existing,
        ...patch,
      };

      return {
        ...current,
        checklistProgress: existing
          ? current.checklistProgress.map((item) => (item.id === id ? nextItem : item))
          : [...current.checklistProgress, nextItem],
      };
    });
  };

  const exportImprovements = () => {
    downloadCsv(
      '5s-improvement-register.csv',
      // The page's own column names: an export is read by whoever made it.
      ['areaOwner', 'date', 'when', 'duration', 'symptomLoss', 'rootCause', 'teamDecision', 'actionPlan', 'management', 'status'].map(
        (key) => t(`fiveSRegisters.${key}`),
      ),
      state.improvements.map((item) => [
        `${item.area} / ${item.responsible}`,
        item.recordDate,
        item.whenObserved,
        item.duration,
        item.symptomLoss,
        item.rootCause,
        item.teamDecision,
        item.actionPlan,
        item.managementDecision,
        t(`fiveSRegisters.improvementStatus.${item.status}`),
      ]),
    );
    setActionMessage(t('fiveSRegisters.improvementsExported'));
  };

  const exportImplementationCards = () => {
    downloadCsv(
      '5s-implementation-cards.csv',
      [
        t('fiveSRegisters.tag'),
        t('fiveSRegisters.numberPlaceholder'),
        t('fiveSRegisters.quantityPlaceholder'),
        ...['item', 'reason', 'department', 'date', 'owner', 'decision', 'status'].map((key) => t(`fiveSRegisters.${key}`)),
      ],
      state.implementationCards.map((item) => [
        item.tagType,
        item.itemNumber,
        item.quantity,
        item.itemName,
        t(`fiveSRegisters.reasons.${item.reason}`),
        item.department,
        item.date,
        item.owner,
        item.decision,
        t(`fiveSRegisters.cardStatus.${item.status}`),
      ]),
    );
    setActionMessage(t('fiveSRegisters.cardsExported'));
  };

  const exportAssessment = () => {
    downloadCsv(
      '5s-organization-baseline-assessment.csv',
      ['category', 'criterion', 'score', 'note'].map((key) => t(`fiveSRegisters.${key}`)),
      content.assessmentCriteria.map((criterion) => {
        const score = scoreById.get(criterion.id);
        return [criterion.category, criterion.criterion, score?.score ?? 0, score?.note ?? ''];
      }),
    );
    setActionMessage(t('fiveSRegisters.assessmentExported'));
  };

  const exportChecklist = () => {
    downloadCsv(
      '5s-public-area-checklist.csv',
      [t('fiveSRegisters.checklistGroup'), t('fiveSRegisters.checklistItem'), t('fiveSRegisters.checklistDone'), t('fiveSRegisters.note')],
      checklistItems.map((item) => {
        const progress = checklistById.get(item.id);
        return [item.group, item.item, progress?.done ? t('common.yes') : t('common.no'), progress?.note ?? ''];
      }),
    );
    setActionMessage(t('fiveSRegisters.checklistExported'));
  };

  return (
    <div className="space-y-6">
      {actionMessage && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300">
          {actionMessage}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card title={t('fiveSRegisters.cadenceTitle')} subtitle={t('fiveSRegisters.cadenceSubtitle')}>
          <div className="divide-y divide-gray-200 dark:divide-gray-700">
            {content.operatingCadence.map((item) => (
              <div key={item.title} className="grid gap-x-3 gap-y-1 py-3 sm:grid-cols-[1fr_auto]">
                <div className="flex items-center gap-2 font-medium text-gray-900 dark:text-white">
                  <CalendarDays className="h-4 w-4 text-blue-500" />
                  {item.title}
                </div>
                <div className="text-sm font-medium text-gray-600 dark:text-gray-300">{item.timing}</div>
                <div className="text-sm text-gray-600 dark:text-gray-400 sm:col-span-2">{item.detail}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card title={t('fiveSRegisters.labelsTitle')} subtitle={t('fiveSRegisters.labelsSubtitle')}>
          <div className="space-y-3">
            {content.labelStandards.map((item, index) => (
              <div key={item} className="flex gap-3 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700">
                <div className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700 dark:bg-blue-950/30 dark:text-blue-300">
                  {index + 1}
                </div>
                <div className="text-gray-700 dark:text-gray-300">{item}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* The two row-by-row registers (FiveSRegisterTables): this page keeps their rows and saves them. */}
      <ImprovementRegister
        items={state.improvements}
        loaded={loaded}
        canEdit={canEdit}
        onExport={exportImprovements}
        onAdd={addImprovement}
        onRemove={(id) => setPendingRemoval({ kind: 'improvement', id })}
        onChange={updateImprovement}
        tasks={improvementTasks}
        canRaiseTasks={canRaiseTasks}
        onRaiseTask={(item) => void raiseImprovementTask(item)}
      />

      <ImplementationCards
        items={state.implementationCards}
        loaded={loaded}
        canEdit={canEdit}
        onExport={exportImplementationCards}
        onAdd={addImplementationCard}
        onRemove={(id) => setPendingRemoval({ kind: 'implementationCard', id })}
        onChange={updateImplementationCard}
      />

      <Card
        title={t('fiveSRegisters.assessmentTitle')}
        // The maximum is the organization's own standard's, not a number
        // written here: an edited standard has a different one.
        subtitle={t('fiveSRegisters.assessmentSubtitle', { max: content.maxScore })}
        actions={
          <Button variant="outline" size="sm" icon={Download} onClick={exportAssessment} type="button">
            CSV
          </Button>
        }
      >
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
            <div className="text-xs text-gray-500">{t('fiveSRegisters.currentScore')}</div>
            <div className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{assessmentTotal}/{content.maxScore}</div>
          </div>
          <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
            <div className="text-xs text-gray-500">{t('fiveSRegisters.readiness')}</div>
            <div className="mt-1 text-2xl font-semibold text-blue-600 dark:text-blue-300">{assessmentPercent}%</div>
          </div>
          <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
            <div className="text-xs text-gray-500">{t('fiveSRegisters.criteria')}</div>
            <div className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{content.assessmentCriteria.length}</div>
          </div>
        </div>
        <div className="max-h-[520px] overflow-auto rounded-lg border border-gray-200 dark:border-gray-700" tabIndex={0}>
          <fieldset disabled={!canEdit}>
          <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
            <thead className="sticky top-0 bg-gray-50 text-left text-xs font-medium uppercase text-gray-500 dark:bg-gray-800">
              <tr>
                <th className="px-3 py-3">{t('fiveSRegisters.category')}</th>
                <th className="px-3 py-3">{t('fiveSRegisters.criterion')}</th>
                <th className="px-3 py-3">{t('fiveSRegisters.score')}</th>
                <th className="px-3 py-3">{t('fiveSRegisters.note')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {content.assessmentCriteria.map((criterion) => {
                const score = scoreById.get(criterion.id);
                return (
                  <tr key={criterion.id}>
                    <td className="w-52 px-3 py-3 text-gray-600 dark:text-gray-300">{criterion.category}</td>
                    <td className="px-3 py-3 text-gray-800 dark:text-gray-100">{criterion.criterion}</td>
                    <td className="w-28 px-3 py-3">
                      <select className={fieldClass} aria-label={`${t('fiveSRegisters.score')}: ${criterion.criterion}`} value={score?.score ?? 0} onChange={(event) => updateAssessmentScore(criterion.id, { score: Number(event.target.value) })}>
                        {[0, 1, 2, 3, 4, 5].map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="w-72 px-3 py-3">
                      <input className={fieldClass} aria-label={`${t('fiveSRegisters.note')}: ${criterion.criterion}`} value={score?.note ?? ''} onChange={(event) => updateAssessmentScore(criterion.id, { note: event.target.value })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </fieldset>
        </div>
      </Card>

      <Card
        title={t('fiveSRegisters.checklistTitle')}
        subtitle={t('fiveSRegisters.checklistSubtitle')}
        actions={
          <Button variant="outline" size="sm" icon={Download} onClick={exportChecklist} type="button">
            CSV
          </Button>
        }
      >
        <div className="mb-4 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
              <ClipboardList className="h-4 w-4 text-blue-500" />
              {t('fiveSRegisters.setupCompletion')}
            </div>
            <div className="text-sm font-semibold text-blue-600 dark:text-blue-300">
              {checklistDone}/{checklistItems.length} ({checklistPercent}%)
            </div>
          </div>
        </div>
        <fieldset disabled={!canEdit} className="grid gap-4 xl:grid-cols-2">
          {content.publicChecklistGroups.map((group) => (
            <section key={group.code} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
              <div className="mb-3 flex items-center gap-2 font-medium text-gray-900 dark:text-white">
                <BookOpen className="h-4 w-4 text-blue-500" />
                {group.title}
              </div>
              <div className="space-y-3">
                {group.items.map((item, index) => {
                  const id = `${group.code}-${index + 1}`;
                  const progress = checklistById.get(id);
                  return (
                    <div key={id} className="grid gap-2 rounded-lg border border-gray-100 p-3 dark:border-gray-700 md:grid-cols-[1fr_220px]">
                      <label className="flex items-start gap-3 text-sm text-gray-700 dark:text-gray-300">
                        <input
                          className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600"
                          type="checkbox"
                          checked={progress?.done ?? false}
                          onChange={(event) => updateChecklistProgress(id, { done: event.target.checked })}
                        />
                        <span>{item}</span>
                      </label>
                      <input
                        className={fieldClass}
                        value={progress?.note ?? ''}
                        placeholder={t('fiveSRegisters.note')}
                        aria-label={`${t('fiveSRegisters.note')}: ${item}`}
                        onChange={(event) => updateChecklistProgress(id, { note: event.target.value })}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </fieldset>
      </Card>

      <Card title={t('fiveSRegisters.recordsTitle')} subtitle={t('fiveSRegisters.recordsSubtitle')}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {(['assessmentSheet', 'auditLog', 'improvementLog', 'infoBoard'] as const)
            .map((key) => [t(`fiveSRegisters.records.${key}.title`), t(`fiveSRegisters.records.${key}.detail`)])
            .map(([title, detail]) => (
            <div key={title} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              <div className="flex items-center gap-2 font-medium text-gray-900 dark:text-white">
                <FileText className="h-4 w-4 text-blue-500" />
                {title}
              </div>
              <div className="mt-2 text-sm text-gray-600 dark:text-gray-400">{detail}</div>
            </div>
          ))}
        </div>
      </Card>

      {hasPermission('guidelines:manage') && (
        <FiveSStandardEditor
          content={content}
          onSave={async (next) => {
            const saved = await fiveSGuidelineService.saveContent(next);
            setContent(saved);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingRemoval)}
        title={
          pendingRemoval?.kind === 'implementationCard'
            ? t('fiveS.deleteImplementationCard')
            : t('fiveS.deleteImprovement')
        }
        message={
          pendingRemoval?.kind === 'implementationCard'
            ? t('fiveS.deleteImplementationCardMessage')
            : t('fiveS.deleteImprovementMessage')
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={confirmRemoval}
        onCancel={() => setPendingRemoval(null)}
      />
    </div>
  );
};

export default FiveSGuidelineRegisters;
