/** Unit test for PayPage.tsx: one's own bands for everybody, all bands and editing only for HR. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PayPage from './PayPage';

const service = vi.hoisted(() => ({ all: vi.fn(), setBand: vi.fn(), mine: vi.fn() }));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock('../services/pay.service', () => ({ payService: service }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => auth.permissions.includes(p) }) }));

const q2 = { kind: 'q', key: 'Q2', min: 1500000, mid: 1800000, max: 2100000, components: { base: 1500000 } };

describe('PayPage', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.mine.mockResolvedValue({ currency: 'MNT', qLevel: 2, gradeBand: null, bands: [q2] });
  });

  it('an employee sees their own band and the notice, and never asks for all bands', async () => {
    auth.permissions = [];
    render(<MemoryRouter><PayPage /></MemoryRouter>);
    expect(await screen.findByText('1,500,000 MNT')).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('not market pay');
    expect(service.all).not.toHaveBeenCalled();
  });

  it('HR sets a band', async () => {
    auth.permissions = ['org:update'];
    service.all.mockResolvedValue({ currency: 'MNT', bands: [q2] });
    service.setBand.mockResolvedValue({ currency: 'MNT', bands: [q2] });
    render(<MemoryRouter><PayPage /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText('Change a band'), { target: { value: 'q:Q3' } });
    fireEvent.change(screen.getByLabelText('Minimum'), { target: { value: '2000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(service.setBand).toHaveBeenCalledWith(expect.objectContaining({ kind: 'q', key: 'Q3', min: 2000000 })));
  });
});
