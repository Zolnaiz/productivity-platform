/**
 * 5S audits (STATUS P2-15, split out of operations.service.ts): checklists, the runs walked against them, the score
 * the server works out from the answers, the floor-plan version a run was walked on, the score written back onto
 * its zone, and the corrective work a failing run raises. OperationsService keeps the routes' API and calls this;
 * corrective work goes through TaskRecords.createTask (handed in as `raiseTask`) so it is deduped and announced like
 * any other task.
 */
import { isUUID } from 'class-validator';
import { In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { CHECKS_SINCE_DAYS, standingOf } from './area-standing';
import { findingLines, linesToAdd } from './audit-findings';
import { measuresAnything, scoreFromAnswers, unanswered } from './audit-score';
import { AuditRun } from './entities/audit-run.entity';
import { AuditTemplate } from './entities/audit-template.entity';
import { TaskChecklistItem } from './entities/checklist-item.entity';
import { FiveSLayoutVersion } from './entities/five-s-layout-version.entity';
import { FiveSLayout } from './entities/five-s-layout.entity';
import { User } from '../users/entities/user.entity';
import { TaskSource, TaskStatus, WorkTask } from './entities/task.entity';
import { FiveSRecords } from './five-s-records';
import { OrganizationScope } from './organization-scope';
import { nextPosition } from './project-plan';
import { todayIn } from './task-completion';
import { addDays } from './leave';
import { changeOne } from '../shared/concurrency/change-one';

type CurrentUser = { id?: string; role?: string; organizationId?: string };

/**
 * The mark a 5S area has to reach, and the one below which it needs attention
 * this week rather than next.
 *
 * These lived in the browser, where only one of the three ways of submitting a
 * run could see them: an audit walked on a phone raised no follow-up work at
 * all, and the person walking it usually cannot create tasks in the first
 * place. Deciding here means the same score produces the same work whoever
 * recorded it and from wherever.
 */
const PASSING_SCORE = 85;
const URGENT_SCORE = 70;
const CORRECTIVE_DUE_DAYS = 7;

/** What AuditRecords works with, handed over by OperationsService. */
export interface AuditRecordsDeps {
  auditTemplates: Repository<AuditTemplate>;
  auditRuns: Repository<AuditRun>;
  fiveSLayouts: Repository<FiveSLayout>;
  layoutVersions: Repository<FiveSLayoutVersion>;
  tasks: Repository<WorkTask>;
  scope: OrganizationScope;
  fiveS: FiveSRecords;
  /** TaskRecords.createTask: raises (or finds the open) corrective task. */
  raiseTask: (payload: Partial<WorkTask>, user: CurrentUser) => Promise<unknown>;
  /** The lines of a task, for what a check found; left out by the hand-built service in the specs. */
  checklist?: Repository<TaskChecklistItem>;
  users?: Repository<User>;
}

export class AuditRecords {
  constructor(private readonly deps: AuditRecordsDeps) {}

  findAuditTemplates(user: CurrentUser) {
    const { auditTemplates, scope } = this.deps;
    return auditTemplates.find({
      where: scope.organizationWhere(user),
      order: { createdAt: 'DESC' },
    });
  }

  async createAuditTemplate(payload: Partial<AuditTemplate>, user: CurrentUser) {
    const { auditTemplates, scope } = this.deps;
    // Walked with written answers alone, an area scored 0 % and got an urgent task, whatever was written.
    if (!measuresAnything(payload.questions)) throw apiError(ErrorCode.ChecklistNotScored);

    const template = auditTemplates.create({
      ...payload,
      organizationId: scope.resolveOrganizationId(user, payload.organizationId),
      questions: payload.questions || [],
    });
    return auditTemplates.save(template);
  }

  /**
   * Audit history, newest first.
   *
   * `zoneId` narrows it to one place on the floor plan, which is what the map
   * asks for when somebody opens a zone: how has this area been scoring, and
   * against what baseline.
   */
  findAuditRuns(user: CurrentUser, zoneId?: string) {
    const { auditRuns, scope } = this.deps;
    const where = scope.organizationWhere(user);

    return auditRuns.find({
      where: zoneId ? { ...where, zoneId } : where,
      order: { createdAt: 'DESC' },
    });
  }

  /** The last checks of every area and the fix still open on it (area-standing.ts); no answers, so the list stays light. */
  async findAreaStanding(user: CurrentUser) {
    const { auditRuns, scope } = this.deps;
    const since = new Date();
    since.setDate(since.getDate() - CHECKS_SINCE_DAYS);
    const [checks, fixes] = await Promise.all([
      auditRuns.find({
        where: { ...scope.organizationWhere(user), zoneId: Not(IsNull()), status: Not('draft'), createdAt: MoreThan(since) },
        select: { id: true, zoneId: true, score: true, createdAt: true },
        order: { createdAt: 'DESC' },
      }),
      this.openFixes(user, user?.role === 'user'),
    ]);
    return standingOf(checks, fixes);
  }

  /**
   * The fixes still open, by the area whose check raised them; the newest where an area has several. An employee is
   * given only their own where they are to open one (`ownOnly`), the same as in the task list (TaskRecords.findTasks):
   * a link to anybody else's would open nothing.
   */
  private async openFixes(user: CurrentUser, ownOnly = false) {
    const { auditRuns, tasks, scope } = this.deps;
    const where = scope.organizationWhere(user);
    const open = await tasks.find({
      where: {
        ...where,
        sourceType: TaskSource.AUDIT_RUN,
        status: Not(TaskStatus.DONE),
        ...(ownOnly ? { assigneeId: user.id } : {}),
      },
      order: { createdAt: 'DESC' },
    });
    // The scheduler's «a check is due» tasks share the source type under an id of their own (due-<area>); those ask
    // for a check and are not a fix, and such an id is not one the runs' key column could be asked for.
    const byRun = new Map(open.filter((task) => isUUID(task.sourceId)).map((task) => [task.sourceId!, task]));
    const runs = byRun.size
      ? await auditRuns.find({ where: { ...where, id: In([...byRun.keys()]), zoneId: Not(IsNull()) }, select: { id: true, zoneId: true } })
      : [];
    const areaOf = new Map(runs.map((run) => [run.id, run.zoneId!]));

    const fixes = new Map<string, WorkTask>();
    for (const [runId, task] of byRun) {
      const zoneId = areaOf.get(runId);
      if (zoneId && !fixes.has(zoneId)) fixes.set(zoneId, task);
    }
    return fixes;
  }

  /**
   * Who is putting an area right and by when, for the end of a check on the phone: the findings go onto that work.
   * Told to whoever may check the area, without a link: the task itself may not be theirs to open.
   */
  async openFixOf(zoneId: string, user: CurrentUser) {
    const task = (await this.openFixes(user)).get(zoneId);
    if (!task) return { open: false };
    const holder = task.assigneeId ? await this.deps.users?.findOne({ where: { id: task.assigneeId } }) : null;
    return {
      open: true,
      assignee: holder ? `${holder.firstName ?? ''} ${holder.lastName ?? ''}`.trim() : null,
      dueDate: task.dueDate ?? null,
    };
  }

  async createAuditRun(payload: Partial<AuditRun>, user: CurrentUser) {
    const { auditTemplates, auditRuns, scope } = this.deps;
    // Saving under an id in use would write over that run, whoever's it is.
    if (payload.id && (await auditRuns.findOne({ where: { id: payload.id }, withDeleted: true }))) {
      throw apiError(ErrorCode.EditConflict);
    }
    // A run against a checklist that is not this organization's is refused
    // here, as not found, rather than failing later as a server error.
    const organizationId = scope.resolveOrganizationId(user, payload.organizationId);
    const template = await auditTemplates.findOne({
      where: { id: payload.templateId, ...(organizationId ? { organizationId } : {}) },
    });
    if (!template) {
      throw apiError(ErrorCode.ResourceNotFound, 'AuditTemplate');
    }

    const answers = payload.answers || [];
    // An unanswered question used to count as nought: a checklist sent by accident recorded 0 %, painted the area red
    // and raised urgent work. A draft may be half done.
    if (payload.status && payload.status !== 'draft' && unanswered(template.questions, answers).length) {
      throw apiError(ErrorCode.QuestionsUnanswered);
    }
    // Every question marked as not applying measures nothing: kept, it would stand as a check that scored 0 %.
    const left = new Set(answers.filter((answer) => answer.notApplicable).map((answer) => answer.questionId));
    if (left.size && payload.status !== 'draft' && !measuresAnything(template.questions?.filter(({ id }) => !left.has(id)))) {
      throw apiError(ErrorCode.ChecklistNotScored);
    }

    // The drawing this was walked against, decided before the run is written
    // rather than matched to one afterwards by somebody's memory.
    const version = await this.versionWalkedAgainst(payload, user);

    // The score that decides corrective work and goes into K3 is the server's,
    // worked out from the answers; one sent by the client stands only for a
    // checklist that has nothing to score.
    const score = scoreFromAnswers(template.questions, answers) ?? payload.score;

    const run = auditRuns.create({
      ...payload,
      organizationId: scope.resolveOrganizationId(user, payload.organizationId),
      // Whoever is signed in walked it. An id sent along could have been anybody's.
      auditorId: user?.id ?? payload.auditorId,
      answers,
      score,
      layoutVersionId: version?.id,
      layoutVersionOn: version?.takenOn,
    });

    const saved = await auditRuns.save(run);
    // A checklist from before ChecklistNotScored that measures nothing says nothing about the area.
    if (template.questions?.length && !measuresAnything(template.questions)) return saved;

    await this.applyAuditScoreToZone(saved, user);
    await this.raiseCorrectiveWork(saved, user, template);

    return saved;
  }

  /**
   * The snapshot of the plan this run was walked against.
   *
   * The most recent one, because a plan that has not changed since June is
   * still the June drawing. A plan that has never been snapshotted gets one
   * now: a score with no drawing behind it is the state this was meant to end.
   *
   * Never fails the audit. The run is the measurement, and losing it because a
   * copy of a drawing could not be made would be the wrong trade entirely.
   */
  private async versionWalkedAgainst(payload: Partial<AuditRun>, user: CurrentUser) {
    if (!payload.zoneId) return null;
    const { fiveS, layoutVersions } = this.deps;

    try {
      const layout = await fiveS.layoutHolding(user, (candidate) =>
        (candidate.zones ?? []).some((zone) => zone.id === payload.zoneId),
      );

      if (!layout) return null;

      const latest = await layoutVersions.findOne({
        where: { layoutId: layout.id },
        order: { takenOn: 'DESC' },
      });

      return latest ?? (await fiveS.keepLayoutVersion(layout, user));
    } catch {
      return null;
    }
  }

  /**
   * Raises the work a failing audit calls for.
   *
   * A score is a measurement, and a measurement nobody acts on is a number.
   * The browser used to do this, which meant it happened only when an audit
   * was typed up at a desk by somebody senior enough to create tasks — the
   * daily checks that actually find things raised nothing.
   *
   * It goes through `createTask`, so the work is deduped by its source and the
   * person it lands on is told. The audit is the record and must survive the
   * follow-up failing, so a failure here is logged rather than thrown: losing
   * the run because a task could not be raised would lose the measurement too.
   */
  private async raiseCorrectiveWork(run: AuditRun, user: CurrentUser, template: AuditTemplate) {
    try {
      await this.correctiveWorkFor(run, user, template);
    } catch {
      // Deliberately swallowed: see above.
    }
  }

  /**
   * Raises the follow-up for a run that has already been recorded.
   *
   * The same work the run itself raises, for the case where it did not: a run
   * recorded before this was the server's job, or an area that has not
   * improved since its first task was closed. It is the same code, so the task
   * reads the same either way — a second wording for the same finding is how
   * two lists of work stop matching.
   */
  async raiseAuditFollowUp(id: string, user: CurrentUser) {
    const { auditRuns, auditTemplates, scope } = this.deps;
    const run = await scope.findOneScoped(auditRuns, id, user, 'Audit run');
    const template = await auditTemplates.findOne({ where: { id: run.templateId } });

    return this.correctiveWorkFor(run, user, template);
  }

  /** Writes what the check found onto the task that puts it right, one line each. */
  private async listFindings(taskId: string, run: AuditRun, template: AuditTemplate | null, user: CurrentUser) {
    const { checklist, scope } = this.deps;
    const found = findingLines(template?.questions, run.answers);
    if (!checklist || !found.length) return;
    const existing = await checklist.find({ where: { taskId } });
    const position = nextPosition(existing);
    await checklist.save(
      linesToAdd(found, existing).map((text, index) =>
        checklist.create({
          organizationId: scope.resolveOrganizationId(user, run.organizationId),
          taskId,
          text,
          position: position + index,
          createdBy: user.id,
        }),
      ),
    );
  }

  /**
   * The findings go onto the fix already open for the area; where there is none a new task is raised. Either way the
   * task lists what fell short.
   */
  private async correctiveWorkFor(run: AuditRun, user: CurrentUser, template: AuditTemplate | null) {
    const score = Number(run.score) || 0;

    if (run.status === 'draft' || score >= PASSING_SCORE) {
      return null;
    }

    // One fix at a time for an area. Walked every day while it waits to be put right, it got the same task again
    // every day; what the new walk found goes onto the open one instead.
    const open = run.zoneId ? (await this.openFixes(user)).get(run.zoneId) : undefined;
    if (open) {
      await this.listFindings(open.id, run, template, user);
      return open;
    }

    const layout = run.zoneId
      ? await this.deps.fiveS.layoutHolding(user, (candidate) =>
          (candidate.zones ?? []).some((zone) => zone.id === run.zoneId),
        )
      : null;
    const zone = (layout?.zones ?? []).find((item) => item.id === run.zoneId);
    const place = zone ? [zone.code, zone.name].filter(Boolean).join(' - ') : run.location || 'the audited area';

    // Counted from today on the organization's calendar, not from UTC's.
    const dueDate = addDays(todayIn(), CORRECTIVE_DUE_DAYS);

    const raised = await this.deps.raiseTask(
      {
        title: `5S follow-up: ${place}`,
        titleKey: 'raised.auditFollowUp',
        titleParams: { place },
        description: [
          `The audit on ${todayIn(undefined, run.createdAt ?? new Date())} scored ${score}%.`,
          `The standard for this area is ${PASSING_SCORE}%.`,
          'Bring the area back to its standard; the next audit verifies it.',
        ].join('\n'),
        descriptionKey: 'raised.auditFollowUpBody',
        descriptionParams: {
          date: todayIn(undefined, run.createdAt ?? new Date()),
          score,
          standard: PASSING_SCORE,
        },
        // The area's owner, because a 5S finding belongs to whoever owns the
        // area rather than to whoever happened to walk past it.
        assigneeId: zone?.ownerId,
        sourceType: TaskSource.AUDIT_RUN,
        sourceId: run.id,
        status: TaskStatus.TODO,
        priority: score < URGENT_SCORE ? 'high' : 'medium',
        dueDate,
        estimatedHours: 2,
        actualHours: 0,
      } as Partial<WorkTask>,
      user,
    );
    const taskId = (raised as { id?: string } | null)?.id;
    if (taskId) await this.listFindings(taskId, run, template, user);
    return raised;
  }

  /**
   * Writes a finished run's score onto the zone it audited.
   *
   * This is the joint that closes the 5S loop: the floor plan already carried
   * `lastAuditScore` and `lastAuditAt` fields, but nothing ever set them, so a
   * zone's colour meant whatever someone typed rather than measured condition.
   *
   * Draft runs are ignored — a half-finished checklist should not repaint the
   * map. A run whose zone is no longer on the plan is ignored too, rather than
   * failing the submission: the audit itself is still valid history.
   */
  private async applyAuditScoreToZone(run: AuditRun, user: CurrentUser) {
    if (!run.zoneId || run.status === 'draft') {
      return;
    }

    // The plan holding this zone, which is not necessarily the first one: an
    // audit of a zone on the second floor has to repaint the second floor.
    const holding = await this.deps.fiveS.layoutHolding(user, (candidate) =>
      (candidate.zones ?? []).some((zone) => zone.id === run.zoneId),
    );

    if (!holding) {
      return;
    }

    const auditedAt = (run.createdAt ?? new Date()).toISOString();
    const score = Number(run.score) || 0;

    await changeOne(this.deps.fiveSLayouts, { id: holding.id }, (layout) => {
      // Taken off the plan since: nothing to paint.
      if (!(layout.zones ?? []).some((zone) => zone.id === run.zoneId)) return false;

      layout.zones = layout.zones.map((zone) => {
        if (zone.id !== run.zoneId) {
          return zone;
        }

        // A layered audit resets its own tier's clock as well as the zone's
        // overall condition, because the tiers run independently.
        const tierAudits = run.tier
          ? { ...(zone.tierAudits ?? {}), [String(run.tier)]: { lastAuditAt: auditedAt, lastAuditScore: score } }
          : zone.tierAudits;

        return {
          ...zone,
          ...(tierAudits ? { tierAudits } : {}),
          lastAuditScore: score,
          lastAuditAt: auditedAt,
          // The first score a zone receives becomes its baseline, so later
          // improvement is measurable rather than merely visible.
          baselineScore: zone.baselineScore ?? score,
          baselineAt: zone.baselineAt ?? auditedAt,
        };
      });
    });
  }
}
