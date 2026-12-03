/** Unit test for WorkloadWhatIf.tsx: the chosen moves and hours are sent, and the week is compared person by person. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WorkloadWhatIf from './WorkloadWhatIf';

const workload = vi.hoisted(() => ({
  suggestions: vi.fn().mockResolvedValue([
    { taskId: 't1', title: 'Stock count', dueDate: null, fromUserId: 'ana', toUserId: 'bat', hours: 8, fromPercent: 120, toPercent: 40 },
  ]),
}));
const monitoring = vi.hoisted(() => ({ workloadWhatIf: vi.fn() }));
vi.mock('../../services/workload.service', () => ({ workloadService: workload }));
vi.mock('../../services/monitoring.service', () => ({ monitoringService: monitoring }));
vi.mock('../../services/api', () => ({ isDemoMode: () => false }));

const names: Record<string, string> = { ana: 'Ana', bat: 'Bat' };
const figures = (hours: number, capacity = 40) => ({ open: 2, hours, percent: Math.round((hours / capacity) * 100), level: 'free' as const, capacity });

describe('WorkloadWhatIf', () => {
  it('sends the ticked move and the changed hours, and shows who changes', async () => {
    monitoring.workloadWhatIf.mockResolvedValue({
      today: '2026-12-02',
      people: [
        { userId: 'ana', baseline: figures(48), simulated: figures(40), difference: { hours: -8, percent: -20 } },
        { userId: 'bat', baseline: figures(16), simulated: figures(24, 20), difference: { hours: 8, percent: 80 } },
      ],
      baseline: { over: 1, busiest: 120, spread: 40 },
      simulated: { over: 1, busiest: 120, spread: 0 },
    });
    render(<WorkloadWhatIf members={[{ id: 'ana' }, { id: 'bat' }]} nameOf={(id) => names[id]} />);

    fireEvent.click(await screen.findByLabelText('"Stock count" from Ana to Bat (8 h)'));
    fireEvent.change(screen.getByLabelText('Hours this week for Bat'), { target: { value: '20' } });
    fireEvent.click(screen.getByText('Compare'));

    const result = await screen.findByTestId('what-if-result');
    expect(monitoring.workloadWhatIf).toHaveBeenCalledWith({ moves: [{ taskId: 't1', toUserId: 'bat' }], capacity: { bat: 20 } });
    expect(result.textContent).toContain('unevenness: 40 → 0');
    const rows = within(result).getAllByTestId('what-if-row');
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('+80% · +8 h');
  });
});
