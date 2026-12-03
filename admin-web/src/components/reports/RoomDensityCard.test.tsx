/** Unit test for RoomDensityCard.tsx: 5S per room and per 100 m² on the monthly report. */
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RoomDensityCard from './RoomDensityCard';

const rooms = vi.hoisted(() => ({ overview: vi.fn() }));
vi.mock('../../services/fiveSRooms.service', () => ({ fiveSRoomsService: rooms }));

const row = {
  layoutId: 'plan-1',
  site: 'Plant',
  floor: 'Ground',
  key: 'a+b+c+d',
  name: 'Tool crib',
  areaSquareMetres: 40,
  zones: 2,
  averageScore: 60,
  floorWeightedScore: 88.1,
  auditedShare: 0.78,
  openRedTags: 10,
  tagsPerHundred: 25,
};

describe('RoomDensityCard', () => {
  beforeEach(() => rooms.overview.mockReset());

  it('reads each room per square metre, and says how many zones are in no room', async () => {
    rooms.overview.mockResolvedValue({ rooms: [row, { ...row, key: 'e', name: '', averageScore: null, floorWeightedScore: null }], unplaced: 3 });
    render(<RoomDensityCard />);

    const [first, second] = await screen.findAllByTestId('room-row');
    expect(within(first).getByText('Tool crib')).toBeTruthy();
    expect(within(first).getByText('Plant · Ground')).toBeTruthy();
    expect(within(first).getByText('40 m²')).toBeTruthy();
    expect(within(first).getByText('60%')).toBeTruthy();
    expect(within(first).getByText('88%')).toBeTruthy();
    expect(within(first).getByText('78%')).toBeTruthy();
    expect(within(first).getByText('10 (25 per 100 m²)')).toBeTruthy();
    expect(within(second).getByText('Unnamed room')).toBeTruthy();
    expect(within(second).getAllByText('Never audited')).toHaveLength(2);
    expect(screen.getByText('3 areas are in no room and are not counted here.')).toBeTruthy();
  });

  it('is not shown before any zone has a room', async () => {
    rooms.overview.mockResolvedValue({ rooms: [], unplaced: 4 });
    const { container } = render(<RoomDensityCard />);
    await Promise.resolve();
    expect(container.textContent).toBe('');
  });
});
