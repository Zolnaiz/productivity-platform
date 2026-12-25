/** Unit test for DevelopmentPage.tsx: the plan against 70-20-10, a suggested goal added, the credit balance, spending. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DevelopmentPage from './DevelopmentPage';

const service = vi.hoisted(() => ({ plan: vi.fn(), addGoal: vi.fn(), updateGoal: vi.fn(), credits: vi.fn(), spend: vi.fn(), awardNow: vi.fn(), reverse: vi.fn() }));
vi.mock('../services/development.service', () => ({ developmentService: service }));
vi.mock('../services/people.service', () => ({ peopleService: { getMembers: vi.fn().mockResolvedValue([]) } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, hasPermission: () => false }) }));

describe('DevelopmentPage', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.plan.mockResolvedValue({
      userId: 'me',
      goals: [{ id: 'g1', skill: 'Welding', currentLevel: 2, targetLevel: 4, kind: 'formal', action: 'Course', dueDate: null, status: 'planned', outcome: '' }],
      mix: { experience: 0, social: 0, formal: 100 },
      targetMix: { experience: 70, social: 20, formal: 10 },
      suggestions: [{ skill: 'Welding', currentLevel: 2, targetLevel: 4, kind: 'experience' }],
    });
    service.credits.mockResolvedValue({
      userId: 'me',
      lines: [{ id: 'c1', amount: 30, reason: 'idea', key: 'idea:x', on: '2026-11-01', note: 'Shadow board' }],
      balance: { earned: 30, used: 0, expired: 0, available: 30 },
      rules: {},
    });
  });

  it('shows the plan against 70-20-10 and adds a suggested goal', async () => {
    service.addGoal.mockResolvedValue({});
    render(<MemoryRouter><DevelopmentPage /></MemoryRouter>);
    expect((await screen.findByTestId('learning-mix')).textContent).toContain('Formal training 100% (aim 10%)');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(service.addGoal).toHaveBeenCalledWith(expect.objectContaining({ skill: 'Welding', kind: 'experience' })));
  });

  it('shows the balance and the ledger, and sends a request to spend', async () => {
    service.spend.mockResolvedValue({});
    render(<MemoryRouter><DevelopmentPage /></MemoryRouter>);
    expect(within(await screen.findByTestId('credit-balance')).getAllByText('30').length).toBeGreaterThan(0);
    expect(screen.getByText(/An idea put in place/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('On what'), { target: { value: 'Book' } });
    fireEvent.change(screen.getByLabelText('Credits'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask to spend' }));
    await waitFor(() => expect(service.spend).toHaveBeenCalledWith('Book', 10, ''));
  });

  it('spends once on a double press, and keeps what was typed when it is refused', async () => {
    service.spend.mockRejectedValue(new Error('refused'));
    render(<MemoryRouter><DevelopmentPage /></MemoryRouter>);
    const what = (await screen.findByLabelText('On what')) as HTMLInputElement;
    fireEvent.change(what, { target: { value: 'Book' } });
    fireEvent.change(screen.getByLabelText('Credits'), { target: { value: '10' } });
    fireEvent.submit(what.form!);
    fireEvent.submit(what.form!);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(service.spend).toHaveBeenCalledTimes(1);
    expect(what.value).toBe('Book');
  });
});
