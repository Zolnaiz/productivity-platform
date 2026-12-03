/** Unit test for ReportPrepCard.tsx: K5, the time a monthly report takes, recorded and summed up. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReportPrepCard from './ReportPrepCard';

const prep = vi.hoisted(() => ({ overview: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock('../../services/reportPrep.service', () => ({ reportPrepService: prep }));

const overview = {
  summary: { manual: { count: 1, mean: 240, median: 240 }, system: { count: 1, mean: 48, median: 48 }, reduction: 80 },
  mine: [{ id: 'p1', period: '2026-11', method: 'system', minutes: 48, note: '' }],
};

describe('ReportPrepCard', () => {
  beforeEach(() => {
    prep.overview.mockReset().mockResolvedValue(overview);
    prep.save.mockReset().mockResolvedValue(overview.mine[0]);
    prep.remove.mockReset().mockResolvedValue(undefined);
  });

  it('shows both means and the reduction, without a form for a reader', async () => {
    render(<ReportPrepCard month="2026-11" canRecord={false} />);
    expect(await screen.findByText('80%')).toBeTruthy();
    expect(within(screen.getByTestId('prep-manual')).getByText('240 min')).toBeTruthy();
    expect(within(screen.getByTestId('prep-system')).getByText('48 min')).toBeTruthy();
    expect(within(screen.getByTestId('prep-system')).getByText('Mean of 1 report')).toBeTruthy();
    expect(screen.queryByText('Record the time')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
  });

  it('records a time for the month on the page and takes one back', async () => {
    render(<ReportPrepCard month="2026-11" canRecord />);
    await screen.findByText('80%');
    fireEvent.change(screen.getByLabelText('How it was made'), { target: { value: 'manual' } });
    fireEvent.change(screen.getByLabelText('Minutes spent on 2026-11'), { target: { value: '210' } });
    fireEvent.click(screen.getByText('Record the time'));
    await waitFor(() => expect(prep.save).toHaveBeenCalledWith({ period: '2026-11', method: 'manual', minutes: 210, note: '' }));
    expect(await screen.findByText('Time recorded.')).toBeTruthy();

    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => expect(prep.remove).toHaveBeenCalledWith('p1'));
  });

  it('says a reduction needs both methods rather than showing a number against nothing', async () => {
    prep.overview.mockResolvedValue({
      summary: { manual: { count: 0, mean: null, median: null }, system: { count: 1, mean: 48, median: 48 }, reduction: null },
      mine: [],
    });
    render(<ReportPrepCard month="2026-11" canRecord={false} />);
    expect(await screen.findByText('Needs a time by hand and one with the system')).toBeTruthy();
    expect(within(screen.getByTestId('prep-manual')).getByText('Not timed yet')).toBeTruthy();
  });
});
