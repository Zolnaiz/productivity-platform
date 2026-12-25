/** Unit test for FiveSPage.tsx: the 5S areas as cards, what narrows them, and the ways to the other views. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay } from '../utils/localDay';
import FiveSPage from './FiveSPage';

const mocks = vi.hoisted(() => ({ getPlans: vi.fn(), standing: vi.fn(), permissions: [] as string[] }));

vi.mock('../services/fiveSLayout.service', () => ({ fiveSLayoutService: { getPlans: mocks.getPlans } }));
vi.mock('../services/fiveSAreas.service', () => ({ fiveSAreasService: { standing: mocks.standing } }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (permission: string) => mocks.permissions.includes(permission) }),
}));
// Tested where they live; here only which of them is on screen.
vi.mock('../components/fives/FiveSFloorPlanSetup', () => ({
  default: ({ section }: { section: string }) => <div data-testid="editor">{section}</div>,
}));
vi.mock('../components/fives/FiveSZoneTable', () => ({
  default: ({ onUnsaved }: { onUnsaved: (unsaved: boolean) => void }) => (
    <div data-testid="table">
      <button type="button" onClick={() => onUnsaved(true)}>type</button>
      <button type="button" onClick={() => onUnsaved(false)}>saved</button>
    </div>
  ),
}));
vi.mock('../components/fives/FiveSGuidelineRegisters', () => ({ default: () => <div data-testid="registers" /> }));

const zone = (code: string, name: string, over: Record<string, unknown> = {}) => ({
  id: `z-${code}`,
  code,
  name,
  ownerName: 'Bat Dorj',
  auditFrequency: 'weekly',
  // Checked today, so the next check is a week away.
  lastAuditAt: localDay(),
  redTags: [],
  ...over,
});
const plan = (id: string, site: string, zones: unknown[]) => ({ id, name: site, site, floor: '', zones });
const check = (score: number, on = `${localDay()}T02:00:00.000Z`) => ({ score, on });

const Address = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="address">{pathname + search}</span>;
};
const open = (address = '/fives') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <FiveSPage />
      <Address />
    </MemoryRouter>,
  );
const names = () => screen.queryAllByTestId('area-card').map((card) => within(card).getByRole('heading').textContent);
const address = () => screen.getByTestId('address').textContent;

describe('the 5S areas page', () => {
  beforeEach(() => {
    mocks.permissions = ['audits:create', 'zones:update'];
    mocks.getPlans.mockReset().mockResolvedValue([
      plan('p1', 'Plant', [
        zone('A01', 'Reception', { lastAuditScore: 90 }),
        zone('A02', 'Store', { lastAuditScore: 70, lastAuditAt: '2020-01-01' }),
        zone('A05', 'Tool room', { lastAuditScore: 66, redTags: [{ id: 't1', title: 'Box', disposition: '', status: 'open' }] }),
      ]),
    ]);
    mocks.standing.mockReset().mockResolvedValue([
      { zoneId: 'z-A01', checks: [check(80, '2026-01-01T02:00:00.000Z'), check(90)] },
      { zoneId: 'z-A05', checks: [check(82, '2026-01-01T02:00:00.000Z'), check(66)], fixId: 'fix-1' },
    ]);
  });

  it('puts the worst area first and counts what is below the standard', async () => {
    open();
    expect(await screen.findAllByTestId('area-card')).toHaveLength(3);
    expect(names()).toEqual(['A05 · Tool room', 'A02 · Store', 'A01 · Reception']);
    expect(screen.getByText('Below the 85% standard: 2 of 3 areas')).toBeTruthy();
  });

  it('offers one thing to do about each area: the check when it is due, the open fix before that', async () => {
    open();
    const step = async (name: string) => (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await step('Check: A02 · Store')).toBe('/zone/p1/z-A02?check=1');
    expect(await step('See the fix: A05 · Tool room')).toBe('/tasks/fix-1');
    expect(await step('Check: A01 · Reception')).toBe('/zone/p1/z-A01?check=1');
  });

  it('says what the arrow and the tag on a card mean to somebody who hears them', async () => {
    open();
    expect(await screen.findByRole('img', { name: '16 points down on the check before' })).toBeTruthy();
    expect(screen.getByRole('img', { name: '10 points up on the check before' })).toBeTruthy();
    expect(screen.getByRole('img', { name: '1 red tag' })).toBeTruthy();
  });

  it('narrows the cards by a pill, and keeps the choice in the address', async () => {
    open('/fives?show=below');
    await screen.findAllByTestId('area-card');
    expect(names()).toEqual(['A05 · Tool room', 'A02 · Store']);

    fireEvent.click(screen.getByRole('button', { name: 'With red tags 1' }));
    expect(names()).toEqual(['A05 · Tool room']);
    expect(address()).toBe('/fives?show=tagged');

    fireEvent.click(screen.getByRole('button', { name: 'All 3' }));
    expect(names()).toHaveLength(3);
    expect(address()).toBe('/fives');
  });

  it('says so when no area is like that, with the way back', async () => {
    mocks.getPlans.mockResolvedValue([plan('p1', 'Plant', [zone('A01', 'Reception', { lastAuditScore: 90 })])]);
    open('/fives?show=below');
    fireEvent.click(await screen.findByRole('button', { name: 'Show all areas' }));
    expect(names()).toEqual(['A01 · Reception']);
  });

  it('names the place on a card, and narrows to one, only where there is more than one', async () => {
    const { unmount } = open();
    await screen.findAllByTestId('area-card');
    expect(screen.queryByRole('combobox')).toBeNull();
    unmount();

    mocks.getPlans.mockResolvedValue([
      plan('p1', 'Plant', [zone('A01', 'Reception', { lastAuditScore: 90 })]),
      plan('p2', 'Warehouse', [zone('B01', 'Goods in', { lastAuditScore: 76 })]),
    ]);
    open();
    await screen.findAllByTestId('area-card');
    expect(within(screen.getAllByTestId('area-card')[0]).getByText('Warehouse')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Place' }), { target: { value: 'p1' } });
    expect(names()).toEqual(['A01 · Reception']);
  });

  it('offers somebody who may not check the area itself', async () => {
    mocks.permissions = [];
    open();
    expect((await screen.findByRole('link', { name: 'See the area: A02 · Store' })).getAttribute('href')).toBe('/zone/p1/z-A02');
  });

  it('still shows the last scores when the earlier checks cannot be read', async () => {
    mocks.standing.mockRejectedValue(new Error('down'));
    open();
    expect(await screen.findAllByTestId('area-card')).toHaveLength(3);
    expect(screen.getByRole('status').textContent).toMatch(/earlier checks could not be read/);
  });

  it('says so when the areas cannot be read, and reads them again when asked', async () => {
    mocks.getPlans.mockRejectedValueOnce(new Error('down'));
    open();
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByTestId('area-card')).toHaveLength(3);
  });

  it('tells an organization with no areas where the first one is written down', async () => {
    mocks.getPlans.mockResolvedValue([]);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Add an area' }));
    expect(screen.getByTestId('table')).toBeTruthy();
    expect(address()).toBe('/fives?view=table');
  });

  it('makes the plan editor only when it is asked for, and keeps it from then on', async () => {
    open();
    await screen.findAllByTestId('area-card');
    expect(screen.queryByTestId('editor')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    const editor = screen.getByTestId('editor');
    expect(editor.textContent).toBe('map');

    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(screen.getByTestId('editor')).toBe(editor);
    expect(editor.parentElement?.hidden).toBe(true);
  });

  it('keeps the table behind the other views while its rows are not saved', async () => {
    open('/fives?view=table');
    const table = screen.getByTestId('table');
    fireEvent.click(within(table).getByText('type'));

    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    await screen.findAllByTestId('area-card');
    expect(screen.getByTestId('table')).toBe(table);
    expect(table.parentElement?.hidden).toBe(true);

    fireEvent.click(within(table).getByText('saved'));
    expect(screen.queryByTestId('table')).toBeNull();
  });

  it('keeps the owners and the registers on their own addresses, linked under the cards', async () => {
    const { unmount } = open();
    expect((await screen.findByRole('link', { name: /Areas and owners/ })).getAttribute('href')).toBe('/fives?view=areas');
    expect(screen.getByRole('link', { name: /5S registers/ }).getAttribute('href')).toBe('/fives?view=registers');
    unmount();

    open('/fives?view=registers');
    expect(screen.getByTestId('registers')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('5S registers');
  });
});
