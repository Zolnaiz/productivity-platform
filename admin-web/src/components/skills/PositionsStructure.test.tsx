/** Unit test for PositionsStructure.tsx: the tree with seats and holders, placing a position, extra positions. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PositionsStructure from './PositionsStructure';

const service = vi.hoisted(() => ({ structure: vi.fn(), setPlace: vi.fn(), extras: vi.fn(), addExtra: vi.fn(), endExtra: vi.fn() }));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock('../../services/positions.service', async (original) => ({ ...(await original<object>()), positionsService: service }));
vi.mock('../../services/people.service', () => ({
  peopleService: { getDepartments: vi.fn().mockResolvedValue([{ id: 'd1', name: 'Welding shop' }]) },
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => auth.permissions.includes(p) }) }));

const node = (position: string, extra: Record<string, unknown> = {}) => ({
  position,
  positionKey: position.toLowerCase(),
  reportsTo: null,
  departmentId: null,
  departmentName: null,
  jobFamily: null,
  gradeBand: null,
  seats: { headcount: null, filled: 0, open: null, over: false },
  holders: [],
  extraHolders: [],
  children: [],
  ...extra,
});

const tree = () => [
  node('Director', {
    seats: { headcount: 1, filled: 1, open: 0, over: false },
    holders: [{ id: 'u1', name: 'Bold S' }],
    children: [
      node('Welder', {
        reportsTo: 'director',
        departmentId: 'd1',
        departmentName: 'Welding shop',
        gradeBand: 'G3',
        seats: { headcount: 1, filled: 2, open: 0, over: true },
        holders: [{ id: 'u2', name: 'Dorj B' }, { id: 'u3', name: 'Saraa T' }],
      }),
    ],
  }),
  node('5S coordinator', { extraHolders: [{ id: 'x1', userId: 'u2', name: 'Dorj B', startedAt: '2026-12-01T00:00:00Z' }] }),
];

const members = [
  { id: 'u2', firstName: 'Dorj', lastName: 'B', email: '' },
  { id: 'u3', firstName: 'Saraa', lastName: 'T', email: '' },
] as never[];

describe('PositionsStructure', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    auth.permissions = [];
    service.structure.mockResolvedValue(tree());
  });

  it('shows each position under the one it reports to, with its unit, seats, holders and extra holders', async () => {
    render(<PositionsStructure members={members} />);
    const welder = await screen.findByTestId('position-welder');
    expect(welder.textContent).toContain('Welding shop');
    expect(welder.textContent).toContain('2 of 1 seats filled');
    expect(within(welder).getByText('More people hold it than it has seats')).toBeTruthy();
    expect(within(welder).getByText('Dorj B, Saraa T')).toBeTruthy();
    expect(within(welder).getByText('G3')).toBeTruthy();
    expect(screen.getByTestId('position-5s coordinator').textContent).toContain('Dorj B (extra, since 2026-12-01)');
    // Nobody without the rights sees the controls.
    expect(screen.queryByRole('button', { name: 'Place' })).toBeNull();
    expect(screen.queryByText('Give an extra position')).toBeNull();
  });

  it('an administrator places a position: unit, seats and whom it reports to', async () => {
    auth.permissions = ['org:update'];
    service.setPlace.mockResolvedValue(tree());
    render(<PositionsStructure members={members} />);
    const welder = await screen.findByTestId('position-welder');
    fireEvent.click(within(welder).getByRole('button', { name: 'Place' }));
    fireEvent.change(within(welder).getByLabelText('Seats'), { target: { value: '3' } });
    // A position cannot be offered as its own parent.
    expect(within(within(welder).getByLabelText('Reports to')).queryByRole('option', { name: 'Welder' })).toBeNull();
    fireEvent.click(within(welder).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(service.setPlace).toHaveBeenCalledWith({ position: 'Welder', departmentId: 'd1', headcount: 3, reportsTo: 'director' }));
    expect(service.structure).toHaveBeenCalledTimes(2);
  });

  it('whoever manages people gives an extra position and ends one; a refusal is shown', async () => {
    auth.permissions = ['people:update'];
    service.addExtra.mockRejectedValue({ response: { data: { errorCode: 'VALIDATION_FAILED' } } });
    service.endExtra.mockResolvedValue({});
    render(<PositionsStructure members={members} />);
    fireEvent.click(await screen.findByRole('button', { name: 'End' }));
    await waitFor(() => expect(service.endExtra).toHaveBeenCalledWith('x1'));
    fireEvent.change(screen.getByLabelText('Person'), { target: { value: 'u3' } });
    fireEvent.change(screen.getByLabelText('Position'), { target: { value: '5S coordinator' } });
    fireEvent.click(screen.getByRole('button', { name: 'Give' }));
    await waitFor(() => expect(service.addExtra).toHaveBeenCalledWith('u3', '5S coordinator'));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
