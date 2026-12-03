/** Unit test for CareerPanel.tsx: the checklist against a target, and the request only once all is met. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CareerPanel from './CareerPanel';

const service = vi.hoisted(() => ({ mine: vi.fn(), setTarget: vi.fn(), apply: vi.fn() }));
vi.mock('../../services/career.service', () => ({ careerService: service }));

const career = (ready: boolean, extra: Record<string, unknown> = {}) => ({
  userId: 'me', position: 'Welder', target: 'Line lead', ready, waitingRequest: null,
  items: [
    { kind: 'skill', name: 'Leading', required: 3, current: ready ? 3 : 1, met: ready },
    { kind: 'q_level', name: '', required: 2, current: 2, met: true },
    { kind: 'certificate', name: 'Crane', required: 1, current: 0, met: false },
    { kind: 'training', name: 'Rigging course', required: 1, current: 1, met: true },
  ],
  ...extra,
});
const positions = [{ position: 'Line lead', requirements: [], gradeBand: 'G3' }];

describe('CareerPanel', () => {
  it('shows what is met and what is not, and no request button until all is met', async () => {
    service.mine.mockResolvedValue(career(false));
    render(<CareerPanel positions={positions} />);
    expect(await screen.findByText('Leading: 1 of 3')).toBeTruthy();
    expect(screen.getByText('Level Q2, needs Q2')).toBeTruthy();
    expect(screen.getByText('Certificate in force: Crane')).toBeTruthy();
    expect(screen.getByText('Training finished and verified: Rigging course')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask for the promotion' })).toBeNull();
  });

  it('sends the request once everything is met, then shows it waiting', async () => {
    service.mine.mockResolvedValue(career(true));
    service.apply.mockResolvedValue(career(false, { waitingRequest: { id: 'r', approverId: 'o', submittedAt: '2026-11-27T10:00:00Z' } }));
    render(<CareerPanel positions={positions} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for the promotion' }));
    await waitFor(() => expect(service.apply).toHaveBeenCalledWith(''));
    expect(await screen.findByText(/sent on 2026-11-27/)).toBeTruthy();
  });

  it('choosing a target asks the server', async () => {
    service.mine.mockResolvedValue(career(false, { target: null, items: [] }));
    service.setTarget.mockResolvedValue(career(false));
    render(<CareerPanel positions={positions} />);
    fireEvent.change(await screen.findByLabelText('The position you aim for'), { target: { value: 'Line lead' } });
    await waitFor(() => expect(service.setTarget).toHaveBeenCalledWith('Line lead'));
  });
});
