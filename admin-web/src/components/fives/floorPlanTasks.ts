/**
 * Work raised from the floor plan: a task for an area's setup or rollout, for its open red tags and for an audit that
 * is due, worded in the language of whoever raises it.
 *
 * The editor (FiveSFloorPlanSetup) decides which areas each button covers and shows what `say` is given; which gaps an
 * area has and when its task falls due are floorPlanRules' to say.
 */
import type { TFunction } from 'i18next';
import { operationsService } from '../../services/operations.service';
import { FiveSLayoutPlan, FiveSRedTag, FiveSZone } from '../../types/fiveS.types';
import { dayOfStamp } from '../../utils/localDay';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import { formatLocalDate, getAuditDueDate } from './auditSchedule';
import { ZoneAction, buildZoneTaskPayload, getDateFromToday, getRedTagCount, stageKeys } from './floorPlanRules';

interface ZoneTaskSources {
  plan: FiveSLayoutPlan | null;
  selectedZone?: FiveSZone;
  zonesNeedingLaunchTasks: FiveSZone[];
  rolloutQueue: Array<{ zone: FiveSZone }>;
  openRedTagItems: Array<{ zone: FiveSZone; redTag: FiveSRedTag }>;
  zonesAuditDue: FiveSZone[];
  showAuditControls: boolean;
  /** A gap in words, the same as on the page. */
  actionText: (action: ZoneAction) => string;
  /** Tells the reader what came of it. */
  say: (message: string) => void;
  t: TFunction;
}

export const zoneTasks = ({
  plan,
  selectedZone,
  zonesNeedingLaunchTasks,
  rolloutQueue,
  openRedTagItems,
  zonesAuditDue,
  showAuditControls,
  actionText,
  say,
  t,
}: ZoneTaskSources) => {
  const placeOf = (zone: FiveSZone) => `${zone.code} - ${zone.name}`;

  /**
   * An area's task, in the language of whoever raises it - like a typed task.
   * The gaps are worded by `actionText`, the same as on the page.
   */
  const describeZoneTask = (zone: FiveSZone) => (gaps: ZoneAction[]) =>
    [
      t('fiveS.task.nextActions', {
        actions: gaps.length ? gaps.map(actionText).join(', ') : t('fiveS.action.maintain'),
      }),
      t('fiveS.task.owner', { owner: zone.ownerName || t('fiveS.ui.unassigned') }),
      t('fiveS.task.stage', { stage: t(`fiveS.stage.${stageKeys[zone.stage]}`) }),
      ...(showAuditControls
        ? [t('fiveS.task.auditCycle', { frequency: t(`auditTiers.frequency.${zone.auditFrequency}`) })]
        : []),
      t('fiveS.task.contents', { value: zone.contents || t('fiveS.task.notDocumented') }),
      t('fiveS.task.standard', { value: zone.standard || t('fiveS.task.notDocumented') }),
      t('fiveS.task.labelNote', { value: zone.labelText || t('fiveS.task.notDocumented') }),
    ].join('\n');

  const zoneTaskPayload = (zone: FiveSZone, kind: 'setup' | 'launch' | 'rollout') =>
    buildZoneTaskPayload(
      zone,
      t(`fiveS.task.${kind}Title`, { place: placeOf(zone) }),
      describeZoneTask(zone),
      showAuditControls,
    );

  const createTaskForZone = (zone: FiveSZone, kind: 'setup' | 'rollout' = 'setup') =>
    operationsService.createTask(zoneTaskPayload(zone, kind));

  const createSelectedZoneTask = async () => {
    if (!selectedZone) return;

    try {
      await createTaskForZone(selectedZone);
      say(t('fiveS.ui.msgSetupTaskCreated', { area: `${selectedZone.code} - ${selectedZone.name}` }));
    } catch {
      say(t('fiveS.ui.msgSetupTaskFailed', { area: `${selectedZone.code} - ${selectedZone.name}` }));
    }
  };

  const createLaunchTasks = async () => {
    if (!zonesNeedingLaunchTasks.length) {
      say(
        t(showAuditControls ? 'fiveS.ui.msgAllCompleteWithAudit' : 'fiveS.ui.msgAllComplete'),
      );
      return;
    }

    const dueDate = getDateFromToday(7);

    try {
      await Promise.all(
        zonesNeedingLaunchTasks.map((zone) =>
          operationsService.createTask({ ...zoneTaskPayload(zone, 'launch'), dueDate }),
        ),
      );

      say(t('fiveS.ui.msgLaunchTasks', { count: zonesNeedingLaunchTasks.length }));
    } catch {
      say(t('fiveS.ui.msgLaunchTasksFailed'));
    }
  };

  const createRolloutQueueTask = async (zone: FiveSZone) => {
    try {
      await createTaskForZone(zone, 'rollout');
      say(t('fiveS.ui.msgRolloutTaskCreated', { area: `${zone.code} - ${zone.name}` }));
    } catch {
      say(t('fiveS.ui.msgRolloutTaskFailed', { area: `${zone.code} - ${zone.name}` }));
    }
  };

  const createFilteredRolloutTasks = async () => {
    if (!rolloutQueue.length) {
      say(t('fiveS.ui.msgNoRolloutActions'));
      return;
    }

    try {
      await Promise.all(rolloutQueue.map((item) => createTaskForZone(item.zone, 'rollout')));
      say(t('fiveS.ui.msgRolloutTasks', { count: rolloutQueue.length }));
    } catch {
      say(t('fiveS.ui.msgRolloutTasksFailed'));
    }
  };

  const createRedTagTasks = async () => {
    const legacyRedTagZones = (plan?.zones ?? []).filter((zone) => !zone.redTags?.length && getRedTagCount(zone) > 0);
    const taskCount = openRedTagItems.length + legacyRedTagZones.length;

    if (!taskCount) {
      say(t('fiveS.ui.msgNoOpenRedTags'));
      return;
    }

    const dueDate = getDateFromToday(3);

    try {
      await Promise.all([
        ...openRedTagItems.map(({ zone, redTag }) =>
          operationsService.createTask({
            // In the language of whoever raises it, like a typed task.
            title: t('fiveS.task.redTagTitle', { place: zone.code, item: redTag.title }),
            description: [
              t('fiveS.task.area', { place: placeOf(zone) }),
              t('fiveS.task.disposition', { value: redTag.disposition || t('fiveS.task.notDocumented') }),
              t('fiveS.task.owner', { owner: redTag.ownerName || zone.ownerName || t('fiveS.ui.unassigned') }),
              t('fiveS.task.created', { date: dayOfStamp(redTag.createdAt) || t('fiveS.task.notRecorded') }),
            ].join('\n'),
            assigneeId: redTag.ownerId || zone.ownerId,
            sourceType: 'five_s_red_tag',
            sourceId: redTag.id,
            status: 'todo',
            priority: 'high',
            dueDate: redTag.dueDate || dueDate,
            estimatedHours: 1,
            actualHours: 0,
          }),
        ),
        ...legacyRedTagZones.map((zone) =>
          operationsService.createTask({
            title: t('fiveS.task.redTagsTitle', { place: placeOf(zone) }),
            description: [
              t('fiveS.task.clearRedTags', { count: getRedTagCount(zone) }),
              t('fiveS.task.owner', { owner: zone.ownerName || t('fiveS.ui.unassigned') }),
              t('fiveS.task.contents', { value: zone.contents || t('fiveS.task.notDocumented') }),
              t('fiveS.task.standard', { value: zone.standard || t('fiveS.task.notDocumented') }),
            ].join('\n'),
            assigneeId: zone.ownerId,
            sourceType: 'five_s_red_tag',
            sourceId: zone.id,
            status: 'todo',
            priority: 'high',
            dueDate,
            estimatedHours: 1,
            actualHours: 0,
          }),
        ),
      ]);

      say(t('fiveS.ui.msgCleanupTasks', { count: taskCount }));
    } catch {
      say(t('fiveS.ui.msgRedTagTasksFailed'));
    }
  };

  const createAuditDueTasks = async () => {
    if (!zonesAuditDue.length) {
      say(t('fiveS.ui.msgNoAuditsDue'));
      return;
    }

    const dueDate = formatLocalDate();

    try {
      await Promise.all(
        zonesAuditDue.map((zone) =>
          operationsService.createTask({
            title: t('fiveS.task.auditDueTitle', { place: placeOf(zone) }),
            description: [
              t('fiveS.task.auditCycle', { frequency: t(`auditTiers.frequency.${zone.auditFrequency}`) }),
              t('fiveS.task.lastAudit', { date: dayOfStamp(zone.lastAuditAt) || t('fiveS.task.notRecorded') }),
              t('fiveS.task.dueDate', { date: getAuditDueDate(zone) || t('fiveS.task.now') }),
              t('fiveS.task.owner', { owner: zone.ownerName || t('fiveS.ui.unassigned') }),
            ].join('\n'),
            assigneeId: zone.ownerId,
            sourceType: 'audit_run',
            sourceId: `due-${zone.id}`,
            status: 'todo',
            priority: Number(zone.lastAuditScore || 100) < AUDIT_PASSING_SCORE ? 'high' : 'medium',
            dueDate,
            estimatedHours: 1,
            actualHours: 0,
          }),
        ),
      );

      say(t('fiveS.ui.msgAuditTasks', { count: zonesAuditDue.length }));
    } catch {
      say(t('fiveS.ui.msgAuditTasksFailed'));
    }
  };

  return {
    createSelectedZoneTask,
    createLaunchTasks,
    createRolloutQueueTask,
    createFilteredRolloutTasks,
    createRedTagTasks,
    createAuditDueTasks,
  };
};
