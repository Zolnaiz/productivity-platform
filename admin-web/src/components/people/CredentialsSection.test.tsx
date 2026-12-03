/** Unit test for CredentialsSection.tsx: certificates with their state, adding one, and the person's own CV. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CredentialsSection from './CredentialsSection';

const org = vi.hoisted(() => ({ updateProfile: vi.fn() }));
vi.mock('../../services/org.service', () => ({ orgService: org }));
// The CV file has its own test (CvFile.test.tsx); here there is none.
vi.mock('../../services/cvFile.service', () => ({ cvFileService: { get: async () => ({ file: null, canChange: false }) }, CV_ACCEPT: '' }));

const card = {
  userId: 'u1',
  name: 'Bold',
  certificates: [
    { name: 'First aid', issuer: '', issuedOn: null, expiresOn: '2026-05-01', status: 'expired' },
    { name: 'Forklift', issuer: 'MNS', issuedOn: null, expiresOn: '2026-12-20', status: 'expiring' },
  ],
  cv: { summary: 'Warehouse lead', education: [{ school: 'MUST', degree: 'BSc', year: 2018 }], experience: [{ employer: 'Depot', role: 'Picker', from: '2019-02', to: null }] },
} as never;

describe('CredentialsSection', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows each certificate with its state and lets a manager add one', async () => {
    org.updateProfile.mockResolvedValue({});
    const onSaved = vi.fn();
    render(<CredentialsSection card={card} canManage isSelf={false} onSaved={onSaved} />);

    const rows = screen.getAllByTestId('certificate');
    expect(rows[0].textContent).toContain('First aid');
    expect(rows[0].textContent).toContain('ended 2026-05-01');
    expect(rows[1].textContent).toContain('Forklift · MNS');
    expect(rows[1].textContent).toContain('ends 2026-12-20');

    fireEvent.click(screen.getByRole('button', { name: 'Add certificate' }));
    fireEvent.change(screen.getByLabelText('Certificate'), { target: { value: 'Crane' } });
    fireEvent.change(screen.getByLabelText('Valid until'), { target: { value: '2028-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save certificate' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const sent = org.updateProfile.mock.calls[0][1].certificates;
    expect(sent).toHaveLength(3);
    expect(sent[0]).toEqual({ name: 'First aid', issuer: '', issuedOn: null, expiresOn: '2026-05-01' });
    expect(sent[2]).toEqual({ name: 'Crane', issuer: '', issuedOn: null, expiresOn: '2028-01-01' });
    // The CV is read here; only its writer may edit it.
    expect(screen.getByText('Warehouse lead')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit my CV' })).toBeNull();
  });

  it('lets the person edit their own CV and sends it whole', async () => {
    org.updateProfile.mockResolvedValue({});
    render(<CredentialsSection card={card} canManage={false} isSelf onSaved={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add certificate' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Edit my CV' }));
    fireEvent.change(screen.getByLabelText('About me'), { target: { value: 'Shift lead' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save CV' }));

    await waitFor(() => expect(org.updateProfile).toHaveBeenCalled());
    expect(org.updateProfile.mock.calls[0]).toEqual(['u1', { cv: { ...(card as any).cv, summary: 'Shift lead' } }]);
  });
});
