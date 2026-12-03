/** Unit test for AssignmentHistory.tsx: each field's periods, newest first, with dates, why and who. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssignmentHistory from './AssignmentHistory';

const org = vi.hoisted(() => ({ history: vi.fn() }));
vi.mock('../../services/org.service', () => ({ orgService: org }));

describe('AssignmentHistory', () => {
  it('reads the position held now, the one before, and the department', async () => {
    org.history.mockResolvedValue({
      userId: 'u1',
      changes: 3,
      periods: {
        position: [
          { value: 'Foreman', label: 'Foreman', from: '2026-09-01', to: null, changedBy: 'boss', reason: 'promotion' },
          { value: 'Welder', label: 'Welder', from: null, to: '2026-09-01', changedBy: null, reason: null },
        ],
        department: [{ value: 'd1', label: 'Workshop', from: '2026-03-01', to: null, changedBy: 'boss', reason: 'map' }],
        team: [],
      },
    });
    render(<AssignmentHistory userId="u1" nameOf={(id) => (id === 'boss' ? 'Bold' : id)} />);

    const rows = await screen.findAllByTestId('history-period');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('Foreman')).toBeTruthy();
    expect(rows[0].textContent).toContain('since 2026-09-01 · promotion, Bold');
    expect(rows[1].textContent).toContain('until 2026-09-01');
    expect(rows[2].textContent).toContain('Workshop');
    expect(screen.queryByText('Team')).toBeNull();
  });

  it('says nothing was recorded yet', async () => {
    org.history.mockResolvedValue({ userId: 'u1', changes: 0, periods: { position: [], department: [], team: [] } });
    render(<AssignmentHistory userId="u1" nameOf={(id) => id} />);
    expect(await screen.findByText(/No moves recorded yet/)).toBeTruthy();
  });
});
