/** Unit test for HrAnalyticsPage.tsx: the figures, the hidden small-group averages, the CSV download. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import HrAnalyticsPage from './HrAnalyticsPage';

const service = vi.hoisted(() => ({ overview: vi.fn(), csv: vi.fn() }));
vi.mock('../services/hrAnalytics.service', () => ({ hrAnalyticsService: service }));

describe('HrAnalyticsPage', () => {
  it('shows the figures, says when a group is too small, and downloads the CSV', async () => {
    service.overview.mockResolvedValue({
      period: '2026-11', people: 12,
      levels: { Q1: 2, Q2: 5, Q3: 3, Q4: 1, Q5: 0, none: 1 },
      grades: { G1: 0, G2: 1, G3: 2, G4: 1, G5: 0, ungraded: 3 },
      kpiByDepartment: [{ departmentId: 'it', name: 'IT', people: 4, average: 101.5 }, { departmentId: 'ops', name: 'Ops', people: 2, average: null }],
      trainingNeeds: [{ name: 'Safety', people: 5 }],
      promotion: { aiming: 3, ready: 1 },
      credits: { earned: 400, spent: 120, spenders: 3 },
      retention: { atStart: 10, stayed: 9, rate: 90, joined: 2 },
      feeling: 3.8,
    });
    service.csv.mockResolvedValue(new Blob(['x']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    render(<MemoryRouter><HrAnalyticsPage /></MemoryRouter>);
    const figures = await screen.findByTestId('hr-figures');
    expect(within(figures).getByText('90%')).toBeTruthy();
    expect(within(figures).getByText('1 / 3')).toBeTruthy();
    expect(screen.getByText('101.5%')).toBeTruthy();
    expect(screen.getByText('2 scored: too few to show')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => expect(service.csv).toHaveBeenCalled());
  });

  it('says why nothing came, without a spinner that never ends', async () => {
    service.overview.mockRejectedValue(new Error('down'));
    const { container } = render(<MemoryRouter><HrAnalyticsPage /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });
});
