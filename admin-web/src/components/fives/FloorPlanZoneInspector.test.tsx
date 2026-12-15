/** Unit test for FloorPlanZoneInspector.tsx: the selected area's audit date field. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FloorPlanZoneInspector, { FloorPlanZoneInspectorProps } from './FloorPlanZoneInspector';
import { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';

const zone = (over: Partial<FiveSZone> = {}): FiveSZone =>
  ({
    id: 'zone-1',
    code: 'A01',
    name: 'Reception',
    color: '#38bdf8',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    contents: '',
    standard: '',
    labelText: '',
    stage: 'sort',
    auditFrequency: 'weekly',
    redTags: [],
    ...over,
  }) as FiveSZone;

const renderInspector = (selectedZone: FiveSZone) => {
  // Every editor callback is a stub: this test only reads what the panel shows.
  const props = new Proxy({} as FloorPlanZoneInspectorProps, { get: () => vi.fn() });
  render(
    <FloorPlanZoneInspector
      {...props}
      departments={[]}
      users={[]}
      metresPerUnit={0.1}
      plan={{ id: 'plan-1', zones: [selectedZone], objects: [] } as unknown as FiveSLayoutPlan}
      selectedStageGate={null}
      selectedZone={selectedZone}
      selectedZonePlace={null}
      showAuditControls
    />,
  );
};

describe('FloorPlanZoneInspector', () => {
  it('shows the last audit as the local day the server stamped, so the date field is not blank', () => {
    // 07:30 local: in Ulaanbaatar still the day before in UTC.
    renderInspector(zone({ lastAuditAt: new Date(2026, 11, 11, 7, 30).toISOString() }));

    expect(screen.getByDisplayValue('2026-12-11')).toBeTruthy();
  });
});
