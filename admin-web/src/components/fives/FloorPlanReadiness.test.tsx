/** Unit test for FloorPlanReadiness.tsx: the setup figures above the 5S floor plan. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import FloorPlanReadiness from './FloorPlanReadiness';

const counts = { zones: 9, withOwner: 7, withContents: 6, withStandard: 5, redTags: 3, auditDue: 2, riskAreas: 4 };

const figures = () =>
  [...screen.getByTestId('five-s-readiness').children].map((tile) => [tile.children[0].textContent, tile.children[1].textContent]);

describe('FloorPlanReadiness', () => {
  it('shows the setup figures and red tags to everybody', () => {
    render(<FloorPlanReadiness counts={counts} showAuditControls={false} />);

    expect(figures()).toEqual([
      ['Zones', '9'],
      ['Owners', '7'],
      ['Contents', '6'],
      ['Standards', '5'],
      ['Red tags', '3'],
    ]);
  });

  it('adds the audit figures for somebody who runs audits', () => {
    render(<FloorPlanReadiness counts={counts} showAuditControls />);

    expect(figures().slice(5).map(([, value]) => value)).toEqual(['2', '4']);
    expect(screen.getByTestId('five-s-readiness').className).toContain('xl:grid-cols-7');
  });
});
