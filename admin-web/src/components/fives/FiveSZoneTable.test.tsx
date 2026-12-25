/** Unit test for FiveSZoneTable.tsx: 5S area table. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FiveSZoneTable from './FiveSZoneTable';
import { newZone } from './zoneTable';

const mocks = vi.hoisted(() => ({
  getPlans: vi.fn(),
  savePlan: vi.fn(),
  getMembers: vi.fn(),
  list: vi.fn(),
  upload: vi.fn(),
  canEdit: true,
}));

vi.mock('../../services/fiveSLayout.service', () => ({
  fiveSLayoutService: { getPlans: mocks.getPlans, savePlan: mocks.savePlan },
}));
vi.mock('../../services/people.service', () => ({ peopleService: { getMembers: mocks.getMembers } }));
vi.mock('../../services/attachment.service', () => ({
  attachmentService: { list: mocks.list, upload: mocks.upload },
}));
const download = vi.hoisted(() => ({ saveFile: vi.fn(), qrPng: vi.fn() }));
vi.mock('./floorPlanExport', () => ({ saveFile: download.saveFile }));
vi.mock('./zoneLink', async (original) => ({
  ...(await original<typeof import('./zoneLink')>()),
  qrPng: download.qrPng,
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => mocks.canEdit }),
}));

const plan = () => ({
  id: 'plan-1',
  name: 'Plant',
  zones: [{ ...newZone([], 'Assembly', 'z1'), ownerId: undefined }],
});

const renderTable = () =>
  render(
    <MemoryRouter>
      <FiveSZoneTable />
    </MemoryRouter>,
  );

describe('5S area table', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => typeof mock === 'function' && mock.mockReset());
    mocks.canEdit = true;
    mocks.getPlans.mockResolvedValue([plan()]);
    mocks.getMembers.mockResolvedValue([{ id: 'u1', firstName: 'Bat', lastName: 'Dorj' }]);
    mocks.list.mockResolvedValue([]);
    mocks.savePlan.mockImplementation(async (saved) => saved);
    download.saveFile.mockReset();
    download.qrPng.mockReset();
  });

  it('says how each area stands and when it is checked next', async () => {
    const zone = { ...newZone([], 'Assembly', 'z1'), lastAuditScore: 66, lastAuditAt: '2020-01-01' };
    mocks.getPlans.mockResolvedValue([{ ...plan(), zones: [zone, { ...zone, id: 'z2', code: 'A02', lastAuditScore: undefined, lastAuditAt: undefined }] }]);
    renderTable();

    expect((await screen.findByTestId(`score-${zone.code}`)).textContent).toMatch(/^66%\d+ days late$/);
    expect(screen.getByTestId('score-A02').textContent).toBe('–today');
  });

  it('lists the areas with a QR code each', async () => {
    renderTable();

    expect(await screen.findByDisplayValue('Assembly')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'QR code for area A01' })).toBeTruthy();
  });

  it('downloads an area\'s QR as a PNG named by its code, with its code and name under it', async () => {
    const png = new Blob(['png'], { type: 'image/png' });
    download.qrPng.mockResolvedValue(png);
    renderTable();

    fireEvent.click(await screen.findByRole('button', { name: 'Download the QR code of area A01 as PNG' }));

    await waitFor(() => expect(download.saveFile).toHaveBeenCalledWith(png, 'image/png', '5S_A01.png'));
    expect(download.qrPng).toHaveBeenCalledWith(expect.stringMatching(/\/zone\/plan-1\/z1$/), ['A01', 'Assembly']);
  });

  it('says so when the QR image cannot be made', async () => {
    download.qrPng.mockRejectedValue(new Error('no canvas'));
    renderTable();

    fireEvent.click(await screen.findByRole('button', { name: 'Download the QR code of area A01 as PNG' }));

    expect(await screen.findByText('The QR image could not be made. Try another browser.')).toBeTruthy();
    expect(download.saveFile).not.toHaveBeenCalled();
  });

  it('adds a row, edits it and saves the plan with the new area, area size and owner', async () => {
    renderTable();
    await screen.findByDisplayValue('Assembly');

    await userEvent.click(screen.getByRole('button', { name: 'Add area' }));
    const name = screen.getByLabelText('A02 — name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Store room');
    fireEvent.change(screen.getByLabelText('A02 — area (m²)'), { target: { value: '12.5' } });
    await userEvent.selectOptions(screen.getByLabelText('A02 — responsible'), 'u1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.savePlan).toHaveBeenCalledTimes(1));
    const saved = mocks.savePlan.mock.calls[0][0];
    expect(saved.zones).toHaveLength(2);
    expect(saved.zones[1]).toMatchObject({ code: 'A02', name: 'Store room', areaSquareMetres: 12.5, ownerId: 'u1', ownerName: 'Bat Dorj' });
    expect(await screen.findByRole('status')).toBeTruthy();
  });

  it('will not save a duplicate code, and says why', async () => {
    renderTable();
    await screen.findByDisplayValue('Assembly');

    await userEvent.click(screen.getByRole('button', { name: 'Add area' }));
    const code = screen.getByLabelText('New area — code');
    await userEvent.clear(code);
    await userEvent.type(code, 'A01');

    expect(screen.getAllByText('This code is used twice.')).toHaveLength(2);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('attaches a photo to a saved area', async () => {
    mocks.upload.mockResolvedValue({ id: 'p1' });
    renderTable();
    await screen.findByDisplayValue('Assembly');

    const file = new File(['x'], 'standard.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByLabelText('A01 — attach a photo'), file);

    await waitFor(() =>
      expect(mocks.upload).toHaveBeenCalledWith(file, { ownerType: 'five_s_zone', ownerId: 'z1', kind: 'standard' }),
    );
    expect(await screen.findByText('Photos: 1')).toBeTruthy();
  });

  it('is read-only for someone who may not change areas', async () => {
    mocks.canEdit = false;
    renderTable();
    await screen.findByDisplayValue('Assembly');

    expect(screen.queryByRole('button', { name: 'Add area' })).toBeNull();
    expect((screen.getByLabelText('A01 — name') as HTMLInputElement).disabled).toBe(true);
    // The code leads to the area's page, where the checking is done.
    expect(screen.getByRole('link', { name: 'A01' }).getAttribute('href')).toMatch(/^\/zone\//);
  });

  it('asks in the app before removing an area', async () => {
    renderTable();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove area A01' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByDisplayValue('Assembly')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove area A01' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByDisplayValue('Assembly')).toBeNull();
  });

  it('asks before opening another location over rows that are not saved', async () => {
    mocks.getPlans.mockResolvedValue([plan(), { id: 'plan-2', name: 'Depot', zones: [newZone([], 'Dock', 'z9')] }]);
    renderTable();
    fireEvent.change(await screen.findByDisplayValue('Assembly'), { target: { value: 'Assembly 2' } });

    const location = screen.getByLabelText('Location') as HTMLSelectElement;
    fireEvent.change(location, { target: { value: 'plan-2' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByDisplayValue('Assembly 2')).toBeTruthy();
    expect(location.value).toBe('plan-1');

    fireEvent.change(location, { target: { value: 'plan-2' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Do not save' }));
    expect(screen.getByDisplayValue('Dock')).toBeTruthy();
  });
});
