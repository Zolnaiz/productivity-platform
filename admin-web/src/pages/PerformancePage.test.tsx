/** Unit test for PerformancePage.tsx: the scorecard, the step of the review the viewer acts on, and 360°. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PerformancePage from './PerformancePage';

const service = vi.hoisted(() => ({ review: vi.fn(), addKpi: vi.fn(), updateKpi: vi.fn(), writeReview: vi.fn(), acknowledge: vi.fn(), giveFeedback: vi.fn() }));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock('../services/performance.service', () => ({ performanceService: service }));
vi.mock('../services/people.service', () => ({
  peopleService: {
    getMembers: vi.fn().mockResolvedValue([
      { id: 'me', firstName: 'Me', lastName: 'Self', email: '', isActive: true },
      { id: 'col', firstName: 'Cola', lastName: 'B', email: '', isActive: true },
    ]),
  },
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, hasPermission: (p: string) => auth.permissions.includes(p) }) }));

const loaded = (stage: string, extra: Record<string, unknown> = {}) => ({
  review: { userId: 'me', period: '2026-11', stage, selfNote: '', managerNote: '', strengths: '', improvements: '', goals: '', hrNote: '', employeeComment: '', disputed: false, ...extra },
  scorecard: {
    userId: 'me', period: '2026-11', score: 98.7, suggestedRating: 3, weightsComplete: true,
    kpis: [{ id: 'k1', userId: 'me', title: 'On time', description: '', unit: '%', method: 'higher', source: 'k1_on_time', period: '2026-11', target: 90, milestones: [], actual: 100, achievement: 111.1, weight: 60 }],
  },
  feedback: { manager: [], peers: [], peersWaiting: 2 },
});

describe('PerformancePage', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    auth.permissions = [];
  });

  it('shows the KPIs with what they achieved and the score with its suggested rating', async () => {
    service.review.mockResolvedValue(loaded('self'));
    render(<MemoryRouter><PerformancePage /></MemoryRouter>);
    expect(await screen.findByText('On time')).toBeTruthy();
    expect(screen.getByText('111.1%')).toBeTruthy();
    expect(screen.getByTestId('period-score').textContent).toContain('98.7% → suggests “3 Meets”');
    expect(screen.getByText(/2 colleague\(s\) answered/)).toBeTruthy();
  });

  it('the person writes and sends their own step', async () => {
    service.review.mockResolvedValue(loaded('self'));
    service.writeReview.mockResolvedValue({});
    render(<MemoryRouter><PerformancePage /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText('Rating'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send on' }));
    await waitFor(() => expect(service.writeReview).toHaveBeenCalledWith('me', expect.any(String), expect.objectContaining({ rating: 4, submit: true })));
  });

  it('once approved, the person reads it and may object', async () => {
    service.review.mockResolvedValue(loaded('approved', { finalRating: 3 }));
    service.acknowledge.mockResolvedValue({});
    render(<MemoryRouter><PerformancePage /></MemoryRouter>);
    fireEvent.click(await screen.findByLabelText(/I object/));
    fireEvent.click(screen.getByRole('button', { name: 'I have read it' }));
    await waitFor(() => expect(service.acknowledge).toHaveBeenCalledWith(expect.any(String), '', true));
  });

  it('anybody gives 360° feedback about a colleague', async () => {
    service.review.mockResolvedValue(loaded('manager'));
    service.giveFeedback.mockResolvedValue({ saved: true });
    render(<MemoryRouter><PerformancePage /></MemoryRouter>);
    await screen.findByText('On time');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Cola B' })).toBeTruthy());
    fireEvent.change(screen.getByLabelText('About'), { target: { value: 'col' } });
    fireEvent.change(screen.getAllByLabelText('Strengths').at(-1)!, { target: { value: 'Helps everyone' } });
    fireEvent.click(screen.getByRole('button', { name: 'Give feedback' }));
    await waitFor(() => expect(service.giveFeedback).toHaveBeenCalledWith('col', expect.any(String), 'Helps everyone', ''));
  });

  it('keeps a review half written when a KPI beside it changes', async () => {
    auth.permissions = ['people:update'];
    service.review.mockResolvedValue({ ...loaded('manager'), review: { ...loaded('manager').review, userId: 'col' } });
    service.updateKpi.mockResolvedValue({});
    render(<MemoryRouter><PerformancePage /></MemoryRouter>);
    await screen.findAllByRole('option', { name: 'Cola B' });
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'col' } });

    const form = await screen.findByRole('form', { name: 'Write this step' });
    const strengths = within(form).getByLabelText('Strengths') as HTMLTextAreaElement;
    fireEvent.change(strengths, { target: { value: 'Teaches others' } });
    const before = service.review.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => expect(service.review.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(strengths.value).toBe('Teaches others'));
  });
});
