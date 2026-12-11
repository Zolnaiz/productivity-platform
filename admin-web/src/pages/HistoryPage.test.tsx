/** Unit test for HistoryPage.tsx: the year's timeline read from what the application keeps, and the year filter. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HistoryPage from './HistoryPage';

const mocks = vi.hoisted(() => ({
  getClosedMonths: vi.fn(),
  getProjects: vi.fn(),
  getAuditRuns: vi.fn(),
  getIdeas: vi.fn(),
  getPlans: vi.fn(),
}));

vi.mock('../services/operations.service', () => ({
  operationsService: {
    getClosedMonths: mocks.getClosedMonths,
    getProjects: mocks.getProjects,
    getAuditRuns: mocks.getAuditRuns,
  },
}));
vi.mock('../services/idea.service', () => ({ ideaService: { getIdeas: mocks.getIdeas } }));
vi.mock('../services/fiveSLayout.service', () => ({ fiveSLayoutService: { getPlans: mocks.getPlans } }));

// The page opens on the current year, so the fixtures are dated relative to it.
const thisYear = new Date().getFullYear();
const lastYear = thisYear - 1;

describe('HistoryPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getClosedMonths.mockResolvedValue([{ period: `${thisYear}-03`, closedAt: `${thisYear}-04-02T08:00:00Z` }]);
    mocks.getProjects.mockResolvedValue([
      { id: 'p1', name: 'Line 2 layout', status: 'completed', updatedAt: `${thisYear}-04-20T08:00:00Z` },
      { id: 'p2', name: 'Still running', status: 'active', updatedAt: `${thisYear}-04-21T08:00:00Z` },
      { id: 'p3', name: 'Old warehouse move', status: 'completed', updatedAt: `${lastYear}-11-05T08:00:00Z` },
    ]);
    mocks.getIdeas.mockResolvedValue([
      { id: 'i1', title: 'Shadow boards', status: 'done', reviewedAt: `${thisYear}-04-10T08:00:00Z` },
    ]);
    mocks.getPlans.mockResolvedValue([{ zones: [{ id: 'z1', code: 'A03', name: 'Storage' }] }]);
    mocks.getAuditRuns.mockResolvedValue([
      { id: 'a1', zoneId: 'z1', score: 62, createdAt: `${thisYear}-02-01T08:00:00Z` },
      { id: 'a2', zoneId: 'z1', score: 88, createdAt: `${thisYear}-05-01T08:00:00Z` },
    ]);
  });

  it('lays out the year month by month from what was recorded, newest first', async () => {
    render(<HistoryPage />);

    const timeline = await screen.findByTestId('timeline');
    const events = await within(timeline).findAllByTestId('history-event');
    expect(events.map((event) => event.children[1]?.textContent)).toEqual([
      'A03 - Storage reached the standard: 88%',
      'Project finished: Line 2 layout',
      'Idea put in place: Shadow boards',
      `The month ${thisYear}-03 was signed off`,
      'First audit of A03 - Storage: 62%',
    ]);
    // A project still running is not history yet.
    expect(screen.queryByText(/Still running/)).toBeNull();
    expect(screen.getByText(`${thisYear}, month 4`)).toBeTruthy();
  });

  it('counts each kind of event for the year in the summary', async () => {
    render(<HistoryPage />);

    await screen.findAllByTestId('history-event');
    const summary = screen.getByTestId('year-summary');
    const count = (label: string) => within(summary).getByText(label).nextSibling?.textContent;
    expect(count('Months signed off')).toBe('1');
    expect(count('Projects finished')).toBe('1');
    expect(count('Ideas put in place')).toBe('1');
    expect(count('Areas first audited')).toBe('1');
    expect(count('Areas up to standard')).toBe('1');
  });

  it('switches to an earlier year, offering only the years that have something in them', async () => {
    render(<HistoryPage />);
    await screen.findAllByTestId('history-event');

    const year = screen.getByLabelText('Year') as HTMLSelectElement;
    expect([...year.options].map((option) => option.value)).toEqual([String(thisYear), String(lastYear)]);

    fireEvent.change(year, { target: { value: String(lastYear) } });

    expect(screen.getAllByTestId('history-event')).toHaveLength(1);
    expect(screen.getByText('Project finished: Old warehouse move')).toBeTruthy();
  });

  it('still shows the rest of the history when one of its sources fails, and says when a year is empty', async () => {
    mocks.getProjects.mockRejectedValue(new Error('offline'));
    mocks.getClosedMonths.mockResolvedValue([]);
    mocks.getIdeas.mockResolvedValue([]);
    mocks.getAuditRuns.mockResolvedValue([]);
    mocks.getPlans.mockResolvedValue([]);

    render(<HistoryPage />);

    expect(await screen.findByText('Nothing recorded for this year yet.')).toBeTruthy();
  });

  it('prints the year for the annual review', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<HistoryPage />);
    await screen.findAllByTestId('history-event');

    fireEvent.click(screen.getByText('Print the year'));

    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});
