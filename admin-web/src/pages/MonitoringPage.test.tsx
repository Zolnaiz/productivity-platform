/**
 * Unit test for MonitoringPage.tsx with the service mocked: the composite index and statuses, indicators under their
 * pillar, a what-if, the relationship's "too few months", the productivity tab with the benchmark, and that only an
 * admin sees the add buttons.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Framework, Indicator, Productivity } from '../services/monitoring.service';
import MonitoringPage from './MonitoringPage';

const service = vi.hoisted(() => ({
  framework: vi.fn(),
  simulate: vi.fn(),
  relationship: vi.fn(),
  productivity: vi.fn(),
  saveValue: vi.fn(),
  saveOutput: vi.fn(),
  setSector: vi.fn(),
  createPillar: vi.fn(),
}));
const people = vi.hoisted(() => ({ getOwnPermissions: vi.fn(), getDepartments: vi.fn() }));
vi.mock('../services/monitoring.service', () => ({ monitoringService: service, INDICATOR_SOURCES: ['manual'] }));
vi.mock('../services/people.service', () => ({ peopleService: people }));
// Charts need a laid-out page; jsdom has none, so they are left out here.
vi.mock('../components/monitoring/IndicatorChart', () => ({ default: () => null }));

const indicator = (id: string, name: string, overrides: Partial<Indicator> = {}): Indicator => ({
  id,
  name,
  pillarId: 'p1',
  unit: '%',
  direction: 'higher',
  source: 'manual',
  departmentId: null,
  baselinePeriod: '2026-01',
  baselineValue: 60,
  targetPeriod: '2026-12',
  targetValue: 90,
  weight: 1,
  forecastMethod: 'trend',
  series: [{ period: '2026-11', value: 70 }],
  reading: {
    latest: { period: '2026-11', value: 70 },
    change: 2,
    baseline: 60,
    expected: 87,
    index: 116.7,
    forecast: [{ period: '2026-12', value: 72 }],
    atTarget: 72,
    status: 'off_track',
  },
  ...overrides,
});

const framework: Framework = {
  month: '2026-12',
  months: ['2026-11', '2026-12'],
  sector: null,
  pillars: [{ id: 'p1', name: 'Quality', description: '', position: 0, composite: [{ period: '2026-11', value: 112, coverage: 1 }] }],
  indicators: [indicator('i1', 'Customer complaints solved'), indicator('i2', 'Rework rate', { reading: { ...indicator('x', 'x').reading, status: 'on_track' } })],
  composite: [{ period: '2026-11', value: 112, coverage: 0.8 }],
};

const productivity: Productivity = {
  months: ['2026-11'],
  departments: [{ id: 'd1', name: 'Workshop' }],
  rows: [{ departmentId: 'd1', period: '2026-11', output: 40000000, hours: 800, people: 5, perHour: 50000, perPerson: 8000000, payrollShare: 30, perHourGrowth: 4, shareOfOutput: 100, gapIndex: 100, small: false }],
  organisation: [{ period: '2026-11', output: 40000000, hours: 800, people: 5, perHour: 50000, perPerson: 8000000, departmentsReported: 1 }],
  notes: [],
  benchmark: {
    sector: 'C',
    source: 'National M&E model',
    sectors: [{ code: 'C', name: 'Manufacturing' }],
    annualPerPersonMillion: 96,
    comparison: { code: 'C', name: 'Manufacturing', year: 2026, value: 48, forecast: true, clamped: false, in2035: 80, organisation: 96, ratio: 200 },
    total: null,
  },
};

describe('MonitoringPage', () => {
  beforeEach(() => {
    Object.values(service).forEach((mock) => mock.mockReset());
    service.framework.mockResolvedValue(framework);
    service.productivity.mockResolvedValue(productivity);
    people.getDepartments.mockResolvedValue([{ id: 'd1', name: 'Workshop' }]);
    people.getOwnPermissions.mockResolvedValue({ permissions: ['reports:close'] });
  });

  it('shows the composite index, the statuses and the indicators under their pillar', async () => {
    render(<MonitoringPage />);
    expect((await screen.findByTestId('composite-value')).textContent).toBe('112');
    const counts = screen.getByTestId('status-counts');
    expect(within(counts).getByText('Off track: 1')).toBeTruthy();
    expect(within(counts).getByText('On track: 1')).toBeTruthy();
    const pillar = screen.getByTestId('pillar-p1');
    expect(within(pillar).getByText('Customer complaints solved')).toBeTruthy();
    expect(within(pillar).getByText('Index 112')).toBeTruthy();
    // A manager types values but does not set the framework up.
    expect(screen.queryByText('Add indicator')).toBeNull();
    expect(screen.getAllByText('Value for 2026-12').length).toBe(2);
  });

  it('tries a monthly growth and says where it would end', async () => {
    service.simulate.mockResolvedValue({
      indicatorId: 'i1',
      monthlyGrowth: 5,
      baseline: { forecast: [], atTarget: 72, status: 'off_track' },
      simulated: { forecast: [{ period: '2026-12', value: 92 }], atTarget: 92, status: 'achieved' },
      difference: [],
    });
    render(<MonitoringPage />);
    const card = await screen.findByTestId('indicator-i1');
    fireEvent.change(within(card).getByLabelText('What if it grew (% a month)'), { target: { value: '5' } });
    fireEvent.click(within(card).getByText('Try it'));
    expect((await within(card).findByTestId('simulation-result')).textContent).toContain('92 %');
    expect(service.simulate).toHaveBeenCalledWith('i1', 5);
  });

  it('says how many months there are when too few to relate two indicators', async () => {
    service.relationship.mockResolvedValue({ observations: 4, regression: null });
    render(<MonitoringPage />);
    await screen.findByTestId('pillar-p1');
    fireEvent.change(screen.getByLabelText('Indicator'), { target: { value: 'i1' } });
    fireEvent.click(screen.getByLabelText('Rework rate'));
    fireEvent.click(screen.getByText('Work it out'));
    expect((await screen.findByTestId('relationship-short')).textContent).toContain('there are 4');
    expect(service.relationship).toHaveBeenCalledWith('i1', ['i2']);
  });

  it('shows the department accounts and the sector benchmark on the productivity tab', async () => {
    people.getOwnPermissions.mockResolvedValue({ permissions: ['*'] });
    render(<MonitoringPage />);
    expect(await screen.findByText('Add indicator')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Productivity' }));
    const row = await screen.findByTestId('account-row');
    expect(within(row).getByText('Workshop')).toBeTruthy();
    expect(within(row).getByText('50,000 ₮')).toBeTruthy();
    expect(within(row).getByText('+4.0%')).toBeTruthy();
    const benchmark = screen.getByTestId('benchmark');
    expect(within(benchmark).getByText('96 mln ₮ per person')).toBeTruthy();
    expect(within(benchmark).getByText('200%')).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('Your sector')).toBeTruthy());
  });
});
