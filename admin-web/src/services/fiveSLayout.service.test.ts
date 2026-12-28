/** Unit test for fiveSLayout.service.ts: fiveSLayoutService demo storage. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signInWithToken } from '../test/session';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
}));

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api');
  return {
    ...actual,
    get: apiMocks.get,
    patch: apiMocks.patch,
  };
});

describe('fiveSLayoutService demo storage', () => {
  beforeEach(() => {
    vi.resetModules();
    apiMocks.get.mockReset();
    apiMocks.patch.mockReset();
    localStorage.clear();
  });

  it('loads the default 5S layout plan', async () => {
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.zones.length).toBeGreaterThan(0);
    expect(plan.objects.length).toBeGreaterThan(0);
    expect(plan.zones[0]).toHaveProperty('ownerName');
    expect(plan.zones[1].redTags?.length).toBeGreaterThan(0);
    expect(plan.backgroundImage).toBe('');
    expect(plan.backgroundOpacity).toBe(0.55);
    expect(plan.showGrid).toBe(true);
  });

  it('recovers the default layout when stored data is invalid JSON', async () => {
    localStorage.setItem('productivity-demo-5s-layouts', '{broken-json');
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.zones.length).toBeGreaterThan(0);
    expect(localStorage.getItem('productivity-demo-5s-layouts')).not.toBe('{broken-json');
  });

  it('carries forward a plan drawn before the demo held more than one', async () => {
    // Somebody's demo is their work: seeding fresh fixtures over it would be
    // the one thing they would notice.
    localStorage.setItem(
      'productivity-demo-5s-layout',
      JSON.stringify({
        id: 'their-plan',
        name: 'Their plan',
        site: 'Theirs',
        scale: '1 square = 1 meter',
        zones: [{ id: 'z1', code: 'A01', name: 'Theirs', stage: 'sort', auditFrequency: 'weekly' }],
        objects: [],
      }),
    );
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plans = await fiveSLayoutService.getPlans();

    expect(plans).toHaveLength(1);
    expect(plans[0].id).toBe('their-plan');
    expect(localStorage.getItem('productivity-demo-5s-layout')).toBeNull();
  });

  it('seeds a second building, so a plan per floor is visible without a backend', async () => {
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plans = await fiveSLayoutService.getPlans();

    expect(plans.length).toBeGreaterThan(1);
    expect(new Set(plans.map((plan) => plan.site)).size).toBeGreaterThan(1);
  });

  it('adds a real second plan rather than pretending to', async () => {
    const { fiveSLayoutService } = await import('./fiveSLayout.service');
    const before = (await fiveSLayoutService.getPlans()).length;

    const added = await fiveSLayoutService.createPlan({ name: 'Mezzanine', site: 'Demo Warehouse', floor: 'Mezzanine' });
    const after = await fiveSLayoutService.getPlans();

    expect(after).toHaveLength(before + 1);
    expect(after.some((plan) => plan.id === added.id)).toBe(true);
    // Empty: a floor somebody adds is a floor they then draw on.
    expect(added.zones).toHaveLength(0);
  });

  it('will not delete the last plan an organization has', async () => {
    const { fiveSLayoutService } = await import('./fiveSLayout.service');
    const plans = await fiveSLayoutService.getPlans();

    for (const plan of plans.slice(1)) {
      await fiveSLayoutService.deletePlan(plan.id);
    }

    await expect(fiveSLayoutService.deletePlan(plans[0].id)).resolves.toEqual({
      id: plans[0].id,
      deleted: false,
    });
    expect(await fiveSLayoutService.getPlans()).toHaveLength(1);
  });

  it('normalizes stored plans that predate red-tag metadata', async () => {
    localStorage.setItem(
      'productivity-demo-5s-layout',
      JSON.stringify({
        id: 'old-layout',
        name: 'Old layout',
        site: 'HQ',
        scale: '1 square = 1 meter',
        zones: [
          {
            id: 'zone-1',
            code: 'A01',
            name: 'Reception',
            color: '#38bdf8',
            x: 10,
            y: 10,
            width: 100,
            height: 80,
            contents: '',
            standard: '',
            labelText: '',
            stage: 'sort',
            auditFrequency: 'weekly',
          },
        ],
        objects: [],
        updatedAt: '2026-06-24T00:00:00.000Z',
      }),
    );
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.zones[0].redTagCount).toBe(0);
    expect(plan.zones[0].redTags).toEqual([]);
    expect(plan.zones[0].lastCleanedAt).toBe('');
    expect(plan.zones[0].lastAuditAt).toBe('');
    expect(plan.showGrid).toBe(true);
  });

  it('creates placeholder red-tag items for legacy count-only zones', async () => {
    localStorage.setItem(
      'productivity-demo-5s-layout',
      JSON.stringify({
        id: 'legacy-red-tag-layout',
        name: 'Legacy layout',
        site: 'HQ',
        scale: '1 square = 1 meter',
        zones: [
          {
            id: 'zone-1',
            code: 'A01',
            name: 'Storage',
            color: '#f59e0b',
            x: 10,
            y: 10,
            width: 100,
            height: 80,
            ownerId: 'u2',
            ownerName: 'Quality Manager',
            contents: '',
            standard: '',
            labelText: '',
            stage: 'sort',
            auditFrequency: 'weekly',
            redTagCount: 2,
          },
        ],
        objects: [],
        updatedAt: '2026-06-24T00:00:00.000Z',
      }),
    );
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.zones[0].redTags).toHaveLength(2);
    expect(plan.zones[0].redTags?.[0].title).toBe('Red-tag item 1');
    expect(plan.zones[0].redTagCount).toBe(2);
  });

  it('creates numbered zones after the current highest code', async () => {
    const { fiveSLayoutService } = await import('./fiveSLayout.service');
    const plan = await fiveSLayoutService.getPlan();

    const zone = fiveSLayoutService.createZone(plan.zones);

    expect(zone.code).toBe('A06');
    expect(zone.stage).toBe('sort');
  });

  it('builds one label row per zone, with the id that its code opens', async () => {
    const { fiveSLayoutService } = await import('./fiveSLayout.service');
    const plan = await fiveSLayoutService.getPlan();

    const [reception] = fiveSLayoutService.buildZoneLabelRows(plan);

    expect(reception).toMatchObject({ id: plan.zones[0].id, code: 'A01', zone: 'Reception', lastAuditScore: '88%' });
    expect(reception.standard).toBe('Front desk clear, visitor chairs aligned, documents sorted before 17:00.');
  });

  it('loads real backend 5S layout when a real token succeeds', async () => {
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce({
      id: 'server-layout',
      organizationId: 'server-org',
      name: 'Server 5S map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      zones: [{ id: 'zone-1', code: 'A01' }],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(apiMocks.get).toHaveBeenCalledWith('/five-s-layout');
    expect(plan.id).toBe('server-layout');
    expect(plan.zones).toHaveLength(1);
  });

  it('leaves an empty backend layout empty', async () => {
    // It used to substitute a sample office here, so somebody signing up was
    // shown a building that was not theirs, with areas named Reception and
    // Workstations, and their first job was working out none of it was real.
    // An empty plan is what a new workspace *is*; the editor asks how to
    // begin rather than pretending the question is answered.
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce({
      id: 'empty-server-layout',
      organizationId: 'server-org',
      name: '5S area map',
      site: 'Workspace',
      scale: '1 square = 1 meter',
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.id).toBe('empty-server-layout');
    expect(plan.zones).toEqual([]);
    expect(plan.objects).toEqual([]);
  });

  it('saves real backend 5S layout without client-only fields', async () => {
    await signInWithToken();
    apiMocks.patch.mockResolvedValueOnce({
      id: 'server-layout',
      organizationId: 'server-org',
      name: 'Updated 5S map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      backgroundImage: 'data:image/png;base64,abc',
      backgroundOpacity: 0.4,
      showGrid: false,
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    await fiveSLayoutService.savePlan({
      id: 'client-layout',
      organizationId: 'client-org',
      name: 'Updated 5S map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      backgroundImage: 'data:image/png;base64,abc',
      backgroundOpacity: 0.4,
      showGrid: false,
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });

    // By id: a building with several floors has to save the floor being
    // edited rather than whichever plan comes back first.
    expect(apiMocks.patch).toHaveBeenCalledWith(
      '/five-s-layouts/client-layout',
      expect.not.objectContaining({
        id: expect.anything(),
        organizationId: expect.anything(),
        updatedAt: expect.anything(),
      }),
    );
  });

  it('sends the audit layers, the routes and the drawing switches', async () => {
    // Edited on the plan and never sent: against a real server a renamed
    // layer or a drawn route was gone on the next reload.
    await signInWithToken();
    apiMocks.patch.mockResolvedValue({ id: 'client-layout', zones: [], objects: [], updatedAt: '2026-09-28T02:10:00.000Z' });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    await fiveSLayoutService.savePlan({
      id: 'client-layout',
      name: 'Plan',
      site: 'HQ',
      scale: '1 square = 1 meter',
      backgroundImage: '',
      backgroundOpacity: 0.5,
      showGrid: true,
      snapToGrid: false,
      showDimensions: true,
      zones: [],
      objects: [],
      auditTiers: [{ tier: 1, name: 'Operator', role: 'user', frequency: 'daily' }],
      routes: [{ id: 'r1', name: 'Parts run', colour: '#ef4444', points: [] }],
      updatedAt: '2026-09-28T02:09:00.000Z',
    });

    expect(apiMocks.patch.mock.calls[0][1]).toMatchObject({
      snapToGrid: false,
      showDimensions: true,
      auditTiers: [{ tier: 1, name: 'Operator' }],
      routes: [{ id: 'r1', name: 'Parts run' }],
    });
  });

  it('tells the server when its copy was read, not when it was last edited', async () => {
    // The editor restamps `updatedAt` on every change; sent as the base, it
    // would claim to have seen a red tag raised from a phone a minute ago.
    await signInWithToken();
    apiMocks.patch.mockResolvedValue({ id: 'client-layout', zones: [], objects: [], updatedAt: '2026-09-28T02:10:00.000Z' });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    await fiveSLayoutService.savePlan({
      id: 'client-layout',
      name: 'Plan',
      site: 'HQ',
      scale: '1 square = 1 meter',
      backgroundImage: '',
      backgroundOpacity: 0.5,
      showGrid: true,
      zones: [],
      objects: [],
      updatedAt: '2026-09-28T02:09:00.000Z',
      readAt: '2026-09-28T02:00:00.000Z',
    });

    expect(apiMocks.patch.mock.calls[0][1]).toMatchObject({ baseUpdatedAt: '2026-09-28T02:00:00.000Z' });
  });

  describe('two people with the plan open', () => {
    const serverPlan = (over: Record<string, unknown> = {}) => ({
      id: 'plan-1', name: 'Ground', site: 'Plant', scale: '1', objects: [], updatedAt: '2026-12-23T01:00:00.000Z',
      zones: [
        { id: 'a', code: 'A01', name: 'Reception', x: 0, y: 0, width: 10, height: 10 },
        { id: 'b', code: 'A02', name: 'Storage', x: 20, y: 0, width: 10, height: 10 },
      ],
      ...over,
    });
    const changesOf = (call: number) => apiMocks.patch.mock.calls[call][1].changes;
    const rename = (plan: any, id: string, name: string) => ({
      ...plan,
      zones: plan.zones.map((zone: any) => (zone.id === id ? { ...zone, name } : zone)),
    });

    it('says what this copy changed, so the server leaves the rest as others left it', async () => {
      await signInWithToken();
      apiMocks.get.mockResolvedValue([serverPlan()]);
      apiMocks.patch.mockImplementation(async (_path: string, body: any) => serverPlan({ zones: body.zones }));
      const { fiveSLayoutService } = await import('./fiveSLayout.service');
      const [plan] = await fiveSLayoutService.getPlans();

      await fiveSLayoutService.savePlan(rename(plan, 'b', 'Main storage'));

      expect(changesOf(0)).toEqual({
        zones: [{ id: 'b', fields: ['name'] }], removedZones: [], redTags: [], removedRedTags: [], parts: [],
      });
    });

    it('after a save, says only what changed since that save', async () => {
      // The editor keeps its own copy and saves it again and again. Named each time, an area renamed an hour ago would
      // be written back over whoever renamed it since.
      await signInWithToken();
      apiMocks.get.mockResolvedValue([serverPlan()]);
      apiMocks.patch.mockImplementation(async (_path: string, body: any) => serverPlan({ zones: body.zones, updatedAt: '2026-12-23T01:05:00.000Z' }));
      const { fiveSLayoutService } = await import('./fiveSLayout.service');
      const [plan] = await fiveSLayoutService.getPlans();
      const first = rename(plan, 'a', 'Front desk');

      await fiveSLayoutService.savePlan(first);
      await fiveSLayoutService.savePlan(rename(first, 'b', 'Main storage'));
      expect(changesOf(1).zones).toEqual([{ id: 'b', fields: ['name'] }]);

      // Undo hands back the older copy: that is a change too.
      await fiveSLayoutService.savePlan(first);
      expect(changesOf(2).zones).toEqual([{ id: 'b', fields: ['name'] }]);
      expect(apiMocks.patch.mock.calls[2][1].zones[1].name).toBe('Storage');
    });

    it('sends again what a failed save did not deliver', async () => {
      await signInWithToken();
      apiMocks.get.mockResolvedValue([serverPlan()]);
      const { fiveSLayoutService } = await import('./fiveSLayout.service');
      const [plan] = await fiveSLayoutService.getPlans();
      const first = rename(plan, 'a', 'Front desk');

      apiMocks.patch.mockRejectedValueOnce(new Error('offline'));
      await expect(fiveSLayoutService.savePlan(first)).rejects.toThrow('offline');
      apiMocks.patch.mockImplementation(async (_path: string, body: any) => serverPlan({ zones: body.zones }));
      await fiveSLayoutService.savePlan(rename(first, 'b', 'Main storage'));

      expect(changesOf(1).zones.map((zone: any) => zone.id)).toEqual(['a', 'b']);
    });

    it('names an undo made while the save it undoes is still on its way', async () => {
      await signInWithToken();
      apiMocks.get.mockResolvedValue([serverPlan()]);
      const { fiveSLayoutService } = await import('./fiveSLayout.service');
      const [plan] = await fiveSLayoutService.getPlans();
      let answer: () => void = () => undefined;
      apiMocks.patch.mockImplementationOnce(
        (_path: string, body: any) => new Promise((resolve) => { answer = () => resolve(serverPlan({ zones: body.zones })); }),
      );
      apiMocks.patch.mockImplementation(async (_path: string, body: any) => serverPlan({ zones: body.zones }));

      const edit = fiveSLayoutService.savePlan(rename(plan, 'a', 'Front desk'));
      const undo = fiveSLayoutService.savePlan(plan);
      expect(apiMocks.patch).toHaveBeenCalledTimes(1);
      answer();
      await Promise.all([edit, undo]);

      expect(changesOf(1).zones).toEqual([{ id: 'a', fields: ['name'] }]);
    });

    it('names an undo of a save whose answer was lost', async () => {
      await signInWithToken();
      apiMocks.get.mockResolvedValue([serverPlan()]);
      const { fiveSLayoutService } = await import('./fiveSLayout.service');
      const [plan] = await fiveSLayoutService.getPlans();

      apiMocks.patch.mockRejectedValueOnce(new Error('connection lost'));
      await expect(fiveSLayoutService.savePlan(rename(plan, 'a', 'Front desk'))).rejects.toThrow('connection lost');
      apiMocks.patch.mockImplementation(async (_path: string, body: any) => serverPlan({ zones: body.zones }));
      await fiveSLayoutService.savePlan(plan);

      expect(changesOf(1).zones).toEqual([{ id: 'a', fields: ['name'] }]);
    });

    it('takes an imported plan whole, because no copy of it was read here', async () => {
      await signInWithToken();
      apiMocks.patch.mockResolvedValue(serverPlan());
      const { fiveSLayoutService } = await import('./fiveSLayout.service');

      await fiveSLayoutService.savePlan({ ...serverPlan(), readAt: '2026-01-01T00:00:00.000Z' } as any);

      expect(apiMocks.patch.mock.calls[0][1]).not.toHaveProperty('changes');
    });
  });

  it('sends the walls, the openings and the scale', async () => {
    // These were left out of the payload for as long as walls existed, so a
    // plan drawn against a real backend was complete on screen and empty again
    // after a reload — dropped on the way out rather than refused.
    await signInWithToken();
    apiMocks.patch.mockResolvedValueOnce({ id: 'server-layout', zones: [], objects: [], updatedAt: '' });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    await fiveSLayoutService.savePlan({
      id: 'client-layout',
      name: 'Drawn map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      metresPerUnit: 1 / 24,
      corners: [
        { id: 'c0', x: 0, y: 0 },
        { id: 'c1', x: 384, y: 0 },
      ],
      walls: [{ id: 'w0', from: 'c0', to: 'c1', thickness: 12 }],
      openings: [{ id: 'o0', wallId: 'w0', kind: 'door', offset: 120, width: 21.6 }],
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });

    expect(apiMocks.patch).toHaveBeenCalledWith(
      '/five-s-layouts/client-layout',
      expect.objectContaining({
        corners: [
          { id: 'c0', x: 0, y: 0 },
          { id: 'c1', x: 384, y: 0 },
        ],
        walls: [{ id: 'w0', from: 'c0', to: 'c1', thickness: 12 }],
        openings: [{ id: 'o0', wallId: 'w0', kind: 'door', offset: 120, width: 21.6 }],
        metresPerUnit: 1 / 24,
      }),
    );
  });

  it('saves a plan that has no id of its own through the organization route', async () => {
    // A workspace whose plan was made by the server's default has the id the
    // browser gave it, and that names nothing the server knows.
    await signInWithToken();
    apiMocks.patch.mockResolvedValueOnce({ id: 'server-layout', zones: [], objects: [], updatedAt: '' });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    await fiveSLayoutService.savePlan({
      id: 'default-5s-office-plan',
      name: 'Office 5S launch map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });

    expect(apiMocks.patch).toHaveBeenCalledWith('/five-s-layout', expect.anything());
  });

  it('asks for every plan the organization has', async () => {
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce([
      { id: 'l1', name: 'Machine shop', site: 'Plant', floor: '1st floor', zones: [], objects: [], updatedAt: '' },
      { id: 'l2', name: 'Offices', site: 'Plant', floor: '2nd floor', zones: [], objects: [], updatedAt: '' },
    ]);
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plans = await fiveSLayoutService.getPlans();

    expect(apiMocks.get).toHaveBeenCalledWith('/five-s-layouts');
    expect(plans.map((plan) => plan.floor)).toEqual(['1st floor', '2nd floor']);
  });

  it('reads the walls back from the server', async () => {
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce({
      id: 'server-layout',
      name: 'Server 5S map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      metresPerUnit: 0.05,
      corners: [{ id: 'c0', x: 0, y: 0 }],
      walls: [{ id: 'w0', from: 'c0', to: 'c1', thickness: 12 }],
      openings: [{ id: 'o0', wallId: 'w0', kind: 'door', offset: 120, width: 21.6 }],
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.walls).toHaveLength(1);
    expect(plan.openings).toHaveLength(1);
    expect(plan.metresPerUnit).toBe(0.05);
  });

  it('drops a door whose wall is gone', async () => {
    // Otherwise the plan keeps an entrance that draws nowhere and can never be
    // reached to delete.
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce({
      id: 'server-layout',
      name: 'Server 5S map',
      site: 'HQ',
      scale: '1 square = 1 meter',
      corners: [{ id: 'c0', x: 0, y: 0 }],
      walls: [{ id: 'w0', from: 'c0', to: 'c1', thickness: 12 }],
      openings: [
        { id: 'o0', wallId: 'w0', kind: 'door', offset: 120, width: 21.6 },
        { id: 'o1', wallId: 'deleted', kind: 'window', offset: 40, width: 28.8 },
      ],
      zones: [],
      objects: [],
      updatedAt: '2026-06-24T00:00:00.000Z',
    });
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    const plan = await fiveSLayoutService.getPlan();

    expect(plan.openings?.map((opening) => opening.id)).toEqual(['o0']);
  });

  it('never draws the sample office over a real workspace’s building', async () => {
    // It was sent without saying which plan, and the server put it over whichever it found first.
    await signInWithToken();
    const { fiveSLayoutService } = await import('./fiveSLayout.service');

    expect(fiveSLayoutService.hasSampleToResetTo()).toBe(false);
    await expect(fiveSLayoutService.resetPlan()).rejects.toThrow();
    expect(apiMocks.patch).not.toHaveBeenCalled();
  });
});
