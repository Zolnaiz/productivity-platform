/**
 * /projects/:id/plan - one project's plan (PLAN_V2 M2): its phases in order, the steps in each phase, the step each
 * one waits for, each step's checklist, and the progress worked out from them on the server (project-plan.ts).
 *
 * A manager (projects:update) adds, renames and removes phases, adds steps into a phase, drags steps within and
 * between phases (or uses the arrow buttons, which send the same order), and chooses what a step waits for.
 * Every change is saved at once and the server's answer redraws the page, so two screens never disagree for
 * long; an order made on a stale screen is refused (PLAN_CHANGED) and the plan is reloaded. Removing a phase asks
 * first and never removes its steps. Anybody else sees the plan and ticks their own steps' checklists.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, GripVertical, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Input from '../components/common/Input';
import TaskChecklist from '../components/projects/TaskChecklist';
import { SaveAsTemplateButton } from '../components/projects/ProjectTemplates';
import { bucketOf, movePhase, moveStep, NO_PHASE, orderOf, PlanOrder, PlanPhase, dependencyAllowed } from '../components/projects/plan';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';
import { operationsService } from '../services/operations.service';
import { peopleService } from '../services/people.service';
import { PlanStep, ProjectPlan, projectPlanService } from '../services/projectPlan.service';
import { memberName, TeamUser } from '../types/people.types';

const statusTone: Record<string, string> = {
  backlog: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  todo: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  in_progress: 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  review: 'bg-purple-50 text-purple-800 dark:bg-purple-950/40 dark:text-purple-200',
  done: 'bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200',
};

const Bar = ({ percent }: { percent: number }) => (
  <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden="true">
    <div className="h-2 rounded-full bg-blue-600" style={{ width: `${percent}%` }} />
  </div>
);

const ProjectPlanPage: React.FC = () => {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const canPlan = hasPermission('projects:update');
  const canManageTasks = hasPermission('tasks:create');
  const canSaveTemplate = hasPermission('projects:create');

  const [plan, setPlan] = useState<ProjectPlan | null>(null);
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phaseDraft, setPhaseDraft] = useState({ name: '', dueDate: '' });
  const [stepDraft, setStepDraft] = useState<{ bucket: string; title: string; assigneeId: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string; dueDate: string } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<PlanPhase | null>(null);
  const [openStep, setOpenStep] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const load = useCallback(
    () =>
      projectPlanService
        .plan(id)
        .then(setPlan)
        .catch((loadError) => setError(apiErrorMessage(loadError, t))),
    [id, t],
  );

  useEffect(() => {
    load();
    // Names are labels, not substance: the plan stands without them.
    peopleService
      .getMembers()
      .then((data) => setMembers((data ?? []).filter((member) => member.isActive !== false)))
      .catch(() => undefined);
  }, [load]);

  const nameOf = useCallback(
    (userId?: string | null) => {
      if (!userId) return undefined;
      const member = members.find((candidate) => candidate.id === userId);
      return member ? memberName(member) : undefined;
    },
    [members],
  );

  /** Runs one change; the server's plan replaces the page's. A stale order reloads instead of guessing. */
  const change = async (step: () => Promise<ProjectPlan>) => {
    setBusy(true);
    setError(null);
    try {
      setPlan(await step());
      return true;
    } catch (changeError) {
      setError(apiErrorMessage(changeError, t));
      await load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const phases = useMemo(() => [...(plan?.phases ?? [])].sort((a, b) => a.position - b.position), [plan]);
  const order = useMemo<PlanOrder | null>(() => (plan ? orderOf(phases, plan.steps) : null), [plan, phases]);
  const stepsIn = (bucket: string) =>
    (order?.steps[bucket] ?? [])
      .map((stepId) => plan?.steps.find((step) => step.id === stepId))
      .filter(Boolean) as PlanStep[];
  const progressOf = (phaseId: string) => plan?.progress.phases.find((phase) => phase.id === phaseId);
  const titleOf = (stepId?: string | null) => plan?.steps.find((step) => step.id === stepId)?.title;

  const reorder = (next: PlanOrder) => change(() => projectPlanService.reorder(id, next));

  const drop = (bucket: string, beforeId: string | null) => (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const stepId = dragging ?? event.dataTransfer.getData('text/plain');
    setDragging(null);
    if (!order || !stepId || stepId === beforeId) return;
    reorder(moveStep(order, stepId, bucket, beforeId));
  };

  const nudge = (step: PlanStep, by: -1 | 1) => {
    if (!order) return;
    const bucket = bucketOf(step, phases);
    const ids = order.steps[bucket];
    const at = ids.indexOf(step.id);
    const before = by < 0 ? ids[at - 1] : ids[at + 2] ?? null;
    if ((by < 0 && at === 0) || (by > 0 && at === ids.length - 1)) return;
    reorder(moveStep(order, step.id, bucket, before ?? null));
  };

  const addPhase = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!phaseDraft.name.trim()) return;
    if (await change(() => projectPlanService.addPhase(id, { name: phaseDraft.name, dueDate: phaseDraft.dueDate || null }))) {
      setPhaseDraft({ name: '', dueDate: '' });
    }
  };

  const addStep = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!stepDraft?.title.trim()) return;
    const draft = stepDraft;
    const done = await change(async () => {
      const created = await operationsService.createTask({
        title: draft.title.trim(),
        projectId: id,
        assigneeId: draft.assigneeId || undefined,
        status: 'todo',
        priority: 'medium',
      });
      return draft.bucket === NO_PHASE || !created?.id
        ? projectPlanService.plan(id)
        : projectPlanService.placeStep(id, created.id, { phaseId: draft.bucket });
    });
    if (done) setStepDraft(null);
  };

  const toggleApproval = (requiresApproval: boolean) =>
    change(async () => {
      await operationsService.updateProject(id, { requiresApproval });
      return projectPlanService.plan(id);
    });

  if (!plan) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline dark:text-blue-300">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t('plan.back')}
        </Link>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : <Card loading><div /></Card>}
      </div>
    );
  }

  const { progress } = plan;

  const renderStep = (step: PlanStep, bucket: string, index: number, count: number) => {
    const mine = step.assigneeId === user?.id;
    return (
      <li
        key={step.id}
        data-testid={`step-${step.id}`}
        draggable={canPlan}
        onDragStart={(event) => {
          event.dataTransfer.setData('text/plain', step.id);
          setDragging(step.id);
        }}
        onDragEnd={() => setDragging(null)}
        onDragOver={(event) => canPlan && event.preventDefault()}
        onDrop={canPlan ? drop(bucket, step.id) : undefined}
        className={`rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900 ${
          dragging === step.id ? 'opacity-50' : ''
        }`}
      >
        <div className="flex items-start gap-2">
          {canPlan && <GripVertical className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-gray-400" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="text-left font-medium text-gray-900 hover:underline dark:text-white"
                aria-expanded={openStep === step.id}
                onClick={() => setOpenStep(openStep === step.id ? null : step.id)}
              >
                {step.title}
              </button>
              <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone[step.status] ?? statusTone.todo}`}>
                {t(`tasks.status.${step.status === 'in_progress' ? 'inProgress' : step.status}`, { defaultValue: step.status })}
              </span>
              {step.waitingOn && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {t('plan.waitsFor', { title: titleOf(step.waitingOn) ?? t('plan.anotherStep') })}
                </span>
              )}
              {step.checklist.total > 0 && (
                <span className="text-xs tabular-nums text-gray-500">
                  ☑ {step.checklist.done}/{step.checklist.total}
                </span>
              )}
            </div>
            <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {nameOf(step.assigneeId) ?? t('plan.nobody')}
              {step.dueDate && <> · {t('plan.due', { date: step.dueDate.slice(0, 10) })}</>}
              {' · '}
              {t('plan.addedBy', { name: nameOf(step.reporterId) ?? '-' })}
              {step.updatedBy && <> · {t('plan.changedBy', { name: nameOf(step.updatedBy) ?? '-' })}</>}
            </div>
          </div>
          {canPlan && (
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800"
                aria-label={t('plan.moveUp', { title: step.title })}
                disabled={busy || index === 0}
                onClick={() => nudge(step, -1)}
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800"
                aria-label={t('plan.moveDown', { title: step.title })}
                disabled={busy || index === count - 1}
                onClick={() => nudge(step, 1)}
              >
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {openStep === step.id && (
          <div className="mt-3 space-y-3">
            {canPlan && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm text-gray-600 dark:text-gray-400">
                  {t('plan.phaseOf')}
                  <select
                    className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
                    value={bucket}
                    disabled={busy}
                    onChange={(event) =>
                      change(() =>
                        projectPlanService.placeStep(id, step.id, {
                          phaseId: event.target.value === NO_PHASE ? null : event.target.value,
                        }),
                      )
                    }
                  >
                    {phases.map((phase) => (
                      <option key={phase.id} value={phase.id}>
                        {phase.name}
                      </option>
                    ))}
                    <option value={NO_PHASE}>{t('plan.noPhase')}</option>
                  </select>
                </label>
                <label className="text-sm text-gray-600 dark:text-gray-400">
                  {t('plan.waitsForLabel')}
                  <select
                    className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
                    value={step.dependsOnTaskId ?? ''}
                    disabled={busy}
                    onChange={(event) =>
                      change(() => projectPlanService.placeStep(id, step.id, { dependsOnTaskId: event.target.value || null }))
                    }
                  >
                    <option value="">{t('plan.waitsForNothing')}</option>
                    {plan.steps
                      // Only choices the server would accept: not itself, never a loop.
                      .filter((other) => other.id !== step.id && dependencyAllowed(step.id, other.id, plan.steps))
                      .map((other) => (
                        <option key={other.id} value={other.id}>
                          {other.title}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            )}
            <TaskChecklist
              taskId={step.id}
              canEdit={mine || canManageTasks}
              nameOf={(userId) => nameOf(userId)}
              onCountChange={(checklist) =>
                setPlan((current) =>
                  current && {
                    ...current,
                    steps: current.steps.map((item) => (item.id === step.id ? { ...item, checklist } : item)),
                  },
                )
              }
            />
          </div>
        )}
      </li>
    );
  };

  const renderBucket = (bucket: string, phase?: PlanPhase, index = 0) => {
    const steps = stepsIn(bucket);
    const counts = phase ? progressOf(phase.id) : progress.unphased;
    if (!phase && steps.length === 0 && !canPlan) return null;
    return (
      <Card key={bucket}>
        <div
          data-testid={`bucket-${bucket}`}
          onDragOver={(event) => canPlan && event.preventDefault()}
          onDrop={canPlan ? drop(bucket, null) : undefined}
          className="space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            {renaming && phase && renaming.id === phase.id ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (
                    await change(() =>
                      projectPlanService.updatePhase(id, phase.id, { name: renaming.name, dueDate: renaming.dueDate || null }),
                    )
                  )
                    setRenaming(null);
                }}
              >
                <Input label={t('plan.phaseName')} value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} />
                <Input label={t('plan.phaseDue')} type="date" value={renaming.dueDate} onChange={(e) => setRenaming({ ...renaming, dueDate: e.target.value })} />
                <Button type="submit" size="sm" disabled={busy}>{t('common.save')}</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setRenaming(null)}>{t('common.cancel')}</Button>
              </form>
            ) : (
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                  {phase ? `${index + 1}. ${phase.name}` : t('plan.noPhase')}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t('plan.stepsDone', { done: counts?.done ?? 0, total: counts?.total ?? 0 })}
                  {phase?.dueDate && <> · {t('plan.due', { date: phase.dueDate.slice(0, 10) })}</>}
                  {phase && progressOf(phase.id)?.late && (
                    <span className="ml-1 font-medium text-red-600 dark:text-red-400">{t('plan.late')}</span>
                  )}
                  {phase && <> · {t('plan.addedBy', { name: nameOf(phase.createdBy) ?? '-' })}</>}
                  {phase?.updatedBy && <> · {t('plan.changedBy', { name: nameOf(phase.updatedBy) ?? '-' })}</>}
                </p>
              </div>
            )}
            {canPlan && phase && renaming?.id !== phase.id && order && (
              <div className="flex flex-wrap gap-1 text-sm">
                <button type="button" className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800" aria-label={t('plan.phaseUp', { name: phase.name })} disabled={busy || index === 0} onClick={() => reorder(movePhase(order, phase.id, -1))}>
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800" aria-label={t('plan.phaseDown', { name: phase.name })} disabled={busy || index === phases.length - 1} onClick={() => reorder(movePhase(order, phase.id, 1))}>
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" className="px-1 text-blue-700 hover:underline dark:text-blue-300" onClick={() => setRenaming({ id: phase.id, name: phase.name, dueDate: phase.dueDate?.slice(0, 10) ?? '' })}>
                  {t('plan.rename')}
                </button>
                <button type="button" className="px-1 text-gray-600 hover:text-red-700 hover:underline dark:text-gray-400" aria-label={t('plan.removePhaseFor', { name: phase.name })} onClick={() => setPendingRemove(phase)}>
                  {t('plan.removePhase')}
                </button>
              </div>
            )}
          </div>
          {phase && counts && <Bar percent={counts.percent} />}

          {steps.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">{canPlan ? t('plan.dropHere') : t('plan.noSteps')}</p>}
          <ul className="space-y-2">{steps.map((step, i) => renderStep(step, bucket, i, steps.length))}</ul>

          {canManageTasks &&
            (stepDraft?.bucket === bucket ? (
              <form onSubmit={addStep} className="flex flex-wrap items-end gap-2">
                <Input label={t('plan.stepTitle')} value={stepDraft.title} onChange={(e) => setStepDraft({ ...stepDraft, title: e.target.value })} required />
                <label className="text-sm text-gray-600 dark:text-gray-400">
                  {t('plan.assignee')}
                  <select
                    className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800"
                    value={stepDraft.assigneeId}
                    onChange={(e) => setStepDraft({ ...stepDraft, assigneeId: e.target.value })}
                  >
                    <option value="">{t('plan.nobody')}</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>{memberName(member)}</option>
                    ))}
                  </select>
                </label>
                <Button type="submit" size="sm" disabled={busy}>{t('plan.addStep')}</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setStepDraft(null)}>{t('common.cancel')}</Button>
              </form>
            ) : (
              <button type="button" className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300" onClick={() => setStepDraft({ bucket, title: '', assigneeId: '' })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('plan.addStep')}
              </button>
            ))}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline dark:text-blue-300">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t('plan.back')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('plan.title', { name: plan.project.name })}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('plan.subtitle')}</p>
        </div>
        {canSaveTemplate && <SaveAsTemplateButton projectId={plan.project.id} projectName={plan.project.name} />}
      </div>

      <Card>
        <div className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <div className="text-gray-500">{t('plan.progress')}</div>
            <div className="text-xl font-semibold tabular-nums">{progress.percent}%</div>
          </div>
          <div>
            <div className="text-gray-500">{t('plan.done')}</div>
            <div className="font-medium tabular-nums">{progress.done} / {progress.total}</div>
          </div>
          <div>
            <div className="text-gray-500">{t('plan.overdue')}</div>
            <div className={`font-medium tabular-nums ${progress.overdue ? 'text-red-600 dark:text-red-400' : ''}`}>{progress.overdue}</div>
          </div>
          <div>
            <div className="text-gray-500">{t('plan.waiting')}</div>
            <div className="font-medium tabular-nums">{progress.waiting}</div>
          </div>
        </div>
        <div className="mt-3"><Bar percent={progress.percent} /></div>
        {canPlan ? (
          <label className="mt-4 flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input type="checkbox" className="mt-1" checked={plan.project.requiresApproval} disabled={busy} onChange={(e) => toggleApproval(e.target.checked)} />
            <span>
              {t('plan.requiresApproval')}
              <span className="block text-xs text-gray-500">{t('plan.requiresApprovalHint')}</span>
            </span>
          </label>
        ) : (
          plan.project.requiresApproval && <p className="mt-3 text-xs text-gray-500">{t('plan.requiresApprovalHint')}</p>
        )}
      </Card>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {phases.map((phase, index) => renderBucket(phase.id, phase, index))}
      {renderBucket(NO_PHASE)}

      {canPlan && (
        <Card>
          <form onSubmit={addPhase} className="flex flex-wrap items-end gap-3">
            <Input label={t('plan.phaseName')} placeholder={t('plan.phasePlaceholder')} value={phaseDraft.name} onChange={(e) => setPhaseDraft({ ...phaseDraft, name: e.target.value })} required />
            <Input label={t('plan.phaseDue')} type="date" value={phaseDraft.dueDate} onChange={(e) => setPhaseDraft({ ...phaseDraft, dueDate: e.target.value })} />
            <Button type="submit" icon={Plus} disabled={busy}>{t('plan.addPhase')}</Button>
          </form>
        </Card>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingRemove)}
        title={t('plan.removePhaseTitle')}
        message={
          <>
            <strong className="text-gray-900 dark:text-white">{pendingRemove?.name}</strong> {t('plan.removePhaseWarning')}
          </>
        }
        confirmLabel={t('plan.removePhase')}
        destructive
        loading={busy}
        onConfirm={async () => {
          const phase = pendingRemove;
          if (phase) await change(() => projectPlanService.removePhase(id, phase.id));
          setPendingRemove(null);
        }}
        onCancel={() => setPendingRemove(null)}
      />
    </div>
  );
};

export default ProjectPlanPage;
