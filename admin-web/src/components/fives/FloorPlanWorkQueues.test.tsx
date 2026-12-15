/** Unit test for FloorPlanWorkQueues.tsx: the rollout queue and the audit walk under the 5S floor plan. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FiveSZone } from '../../types/fiveS.types';
import { FloorPlanAuditWalk, FloorPlanRolloutQueue, RolloutItem, WalkItem } from './FloorPlanWorkQueues';

const zone = (id: string, over: Partial<FiveSZone> = {}): FiveSZone =>
  ({ id, code: id.toUpperCase(), name: `Area ${id}`, stage: 'sort', auditFrequency: 'weekly', ...over }) as FiveSZone;

const rolloutItem = (id: string, over: Partial<RolloutItem> = {}): RolloutItem => ({
  zone: zone(id),
  nextAction: 'Name an owner',
  priority: 'medium',
  dueDate: '2026-12-20',
  ...over,
});

const queue = (items: RolloutItem[], readyCount = 0) => {
  const props = {
    onSelect: vi.fn(),
    onExport: vi.fn(),
    onAdvanceReady: vi.fn(),
    onCreateTasks: vi.fn(),
    onCreateTask: vi.fn(),
  };
  render(<FloorPlanRolloutQueue items={items} readyCount={readyCount} {...props} />);
  return props;
};

describe('FloorPlanRolloutQueue', () => {
  it('lists each area with its next action, stage, due date and priority', () => {
    queue([rolloutItem('a1', { priority: 'high' })], 2);

    expect(screen.getByText('1 open action(s) / 2 ready')).toBeTruthy();
    expect(screen.getByText('Name an owner')).toBeTruthy();
    expect(screen.getByText('1 Sort')).toBeTruthy();
    expect(screen.getByText('Due 2026-12-20')).toBeTruthy();
    expect(screen.getByText('High').className).toContain('text-red-700');
  });

  it('shows the first six and says there are more', () => {
    queue(Array.from({ length: 8 }, (_, index) => rolloutItem(`z${index}`)));

    expect(screen.getAllByText('Name an owner')).toHaveLength(6);
    expect(screen.getByText(/first/i)).toBeTruthy();
  });

  it('hands each button to the editor: select, one task, all tasks, advance, export', () => {
    const props = queue([rolloutItem('a1')], 1);

    fireEvent.click(screen.getByRole('button', { name: 'A1 - Area a1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(props.onSelect).toHaveBeenNthCalledWith(2, 'a1');
    fireEvent.click(screen.getByRole('button', { name: 'Task' }));
    expect(props.onCreateTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1' }));
    for (const button of screen.getAllByRole('button').slice(0, 3)) fireEvent.click(button);
    expect([props.onExport, props.onAdvanceReady, props.onCreateTasks].every((fn) => fn.mock.calls.length === 1)).toBe(true);
  });

  it('turns its buttons off when there is nothing to act on', () => {
    queue([]);

    expect(screen.getByText('Current filters have no open rollout actions.')).toBeTruthy();
    for (const button of screen.getAllByRole('button')) expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});

const walkItem = (id: string, status: WalkItem['timing']['status'], daysUntil: number, over: Partial<FiveSZone> = {}): WalkItem => ({
  zone: zone(id, over),
  timing: { status, dueDate: '2026-12-11', daysUntil },
});

const walk = (items: WalkItem[], dueCount = 0) => {
  const props = { onSelect: vi.fn(), onExport: vi.fn(), onCreateTasks: vi.fn(), onAudit: vi.fn(), onWalked: vi.fn() };
  render(<FloorPlanAuditWalk items={items} dueCount={dueCount} {...props} />);
  return props;
};

describe('FloorPlanAuditWalk', () => {
  it('counts the areas by how soon they are due', () => {
    walk([walkItem('a', 'overdue', -3), walkItem('b', 'due_today', 0), walkItem('c', 'scheduled', 20)], 2);

    expect(screen.getByText('1 overdue / 1 due / 0 upcoming')).toBeTruthy();
    const tiles = screen.getByText('Next 7 days').parentElement!.parentElement!;
    expect(within(tiles).getAllByText(/^[0-9]+$/).map((figure) => figure.textContent)).toEqual(['1', '1', '0', '1']);
  });

  it('lists only the areas to walk now, with their frequency in the reader’s words', () => {
    walk([walkItem('a', 'overdue', -3, { lastAuditScore: 72 }), walkItem('c', 'scheduled', 20)]);

    expect(screen.getByText('3 day(s) overdue')).toBeTruthy();
    expect(screen.getByText('2026-12-11 / Weekly')).toBeTruthy();
    expect(screen.getByText(/72%/)).toBeTruthy();
    expect(screen.queryByText('C - Area c')).toBeNull();
  });

  it('lists the next few when nothing is due, so the walk is never blank', () => {
    walk([walkItem('c', 'scheduled', 20)]);

    expect(screen.getByText('C - Area c')).toBeTruthy();
    expect((screen.getByRole('button', { name: /audit tasks/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('hands audit and walked to the editor for the row’s area', () => {
    const props = walk([walkItem('a', 'due_today', 0)], 1);

    fireEvent.click(screen.getByRole('button', { name: 'Walked' }));
    expect(props.onWalked).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export walk' }));
    expect(props.onExport).toHaveBeenCalled();
  });

  it('says so when there are no areas at all', () => {
    walk([]);
    expect(screen.getByText('No mapped areas for audit walk.')).toBeTruthy();
  });

  it('prints the last audit as a local day, not the raw server stamp', () => {
    // 07:30 local: in Ulaanbaatar still the day before in UTC.
    const stamp = new Date(2026, 11, 11, 7, 30).toISOString();
    walk([walkItem('a1', 'due', 0, { lastAuditAt: stamp })]);

    expect(screen.getByText('Last audit: 2026-12-11')).toBeTruthy();
  });
});
