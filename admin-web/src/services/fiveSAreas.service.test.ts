/** Unit test for fiveSAreas.service.ts in the demo: its areas have a history that ends in the score on their plan. */
import { beforeEach, describe, expect, it } from 'vitest';
import { startDemoSession } from './api';
import { fiveSAreasService } from './fiveSAreas.service';
import { fiveSLayoutService } from './fiveSLayout.service';
import { operationsService } from './operations.service';

describe('how the demo areas stand', () => {
  beforeEach(() => {
    localStorage.clear();
    startDemoSession();
  });

  it('ends every line in the score written on the area, and leaves the one never checked without a line', async () => {
    const [standings, plans] = await Promise.all([fiveSAreasService.standing(), fiveSLayoutService.getPlans()]);
    const zones = plans.flatMap((plan) => plan.zones);
    for (const zone of zones) {
      const checks = standings.find(({ zoneId }) => zoneId === zone.id)?.checks ?? [];
      expect([zone.code, checks[checks.length - 1]?.score]).toEqual([zone.code, zone.lastAuditScore]);
      expect(checks).toHaveLength(zone.lastAuditScore === undefined ? 0 : 12);
    }
  });

  it('points to the open fix a failing check raised, until it is done', async () => {
    await operationsService.createAuditRun({ templateId: 'a1', zoneId: 'zone-1', score: 40, status: 'submitted', answers: [] });
    const fixOf = async () => (await fiveSAreasService.standing()).find(({ zoneId }) => zoneId === 'zone-1')?.fixId;

    const fixId = await fixOf();
    expect((await operationsService.getTasks()).find((task) => task.id === fixId)?.sourceType).toBe('audit_run');

    await operationsService.updateTask(fixId!, { status: 'done' });
    expect(await fixOf()).toBeUndefined();
  });
});
