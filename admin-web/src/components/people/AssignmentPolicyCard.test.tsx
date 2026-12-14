/** Unit test for AssignmentPolicyCard.tsx: the rule for giving out work is saved only when changed, and says how that went. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AssignmentPolicyCard from './AssignmentPolicyCard';

const mocks = vi.hoisted(() => ({ policy: vi.fn(), setPolicy: vi.fn() }));

vi.mock('../../services/workload.service', () => ({ workloadService: mocks }));

const rule = { mode: 'warn' as const, maxOpen: 5, maxPercent: 120 };

describe('AssignmentPolicyCard', () => {
  beforeEach(() => {
    mocks.policy.mockReset().mockResolvedValue(rule);
    mocks.setPolicy.mockReset().mockImplementation(async (next) => next);
  });

  it('writes nothing when a number is only visited', async () => {
    render(<AssignmentPolicyCard />);

    fireEvent.blur(await screen.findByDisplayValue('5'));

    expect(mocks.setPolicy).not.toHaveBeenCalled();
  });

  it('saves a changed number when the field is left, and says so', async () => {
    render(<AssignmentPolicyCard />);

    const field = await screen.findByDisplayValue('5');
    fireEvent.change(field, { target: { value: '8' } });
    fireEvent.blur(field);

    await waitFor(() => expect(mocks.setPolicy).toHaveBeenCalledWith({ ...rule, maxOpen: 8 }));
    expect((await screen.findByRole('status')).textContent).toBeTruthy();
  });

  it('shows nothing until the rule has been read', () => {
    mocks.policy.mockReturnValue(new Promise(() => undefined));
    const { container } = render(<AssignmentPolicyCard />);

    expect(container.textContent).toBe('');
  });
});
