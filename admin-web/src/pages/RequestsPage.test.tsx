/** Unit test for RequestsPage.tsx: deciding a request to me, taking back one of mine, the approval matrix, the committee. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RequestsPage from './RequestsPage';

const service = vi.hoisted(() => ({
  list: vi.fn(),
  approve: vi.fn(),
  returnRequest: vi.fn(),
  cancel: vi.fn(),
  matrix: vi.fn(),
  setMatrix: vi.fn(),
  steps: vi.fn(),
  setSteps: vi.fn(),
  committee: vi.fn(),
  setCommittee: vi.fn(),
}));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock('../services/requests.service', () => ({ requestsService: service, committeeMajority: (members: number) => Math.floor(members / 2) + 1 }));
vi.mock('../services/people.service', () => ({
  peopleService: {
    getMembers: vi.fn().mockResolvedValue([
      { id: 'dev', firstName: 'Dorj', lastName: 'B', email: '' },
      { id: 'boss', firstName: 'Bold', lastName: 'S', email: '' },
    ]),
  },
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'boss' }, hasPermission: (p: string) => auth.permissions.includes(p) }) }));

const request = (id: string, extra: Record<string, unknown> = {}) => ({
  id, type: 'skill', status: 'submitted', requesterId: 'dev', approverId: 'boss', payload: { name: 'Welding', level: 4 },
  subject: 'Welding 4/5', reason: 'Certificate attached', submittedAt: '2026-11-26T09:00:00Z', ...extra,
});

describe('RequestsPage', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    auth.permissions = [];
    // An administrator's page also reads the committee; none unless a test sets one.
    service.committee.mockResolvedValue({ members: [] });
  });

  it('the approver approves with a note, and the list is read again', async () => {
    service.list.mockResolvedValue({ toMe: [request('r1')], mine: [], waitingForMe: 1 });
    service.approve.mockResolvedValue({});
    render(<MemoryRouter><RequestsPage /></MemoryRouter>);
    const row = await screen.findByTestId('request-r1');
    expect(within(row).getByText('Welding 4/5')).toBeTruthy();
    await waitFor(() => expect(within(row).getByText(/from Dorj B/)).toBeTruthy());
    fireEvent.change(within(row).getByLabelText('Note (needed to return)'), { target: { value: 'Well done' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(service.approve).toHaveBeenCalledWith('r1', 'Well done'));
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('a refusal from the server is shown, and my waiting request can be taken back', async () => {
    service.list.mockResolvedValue({ toMe: [], mine: [request('r2', { requesterId: 'me' })], waitingForMe: 0 });
    service.cancel.mockRejectedValue({ response: { data: { errorCode: 'REQUEST_STATE' } } });
    render(<MemoryRouter><RequestsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Take back' }));
    expect(await screen.findByText('This request has already been decided or taken back.')).toBeTruthy();
  });

  it('an administrator sets who decides each kind of request', async () => {
    auth.permissions = ['org:update'];
    service.list.mockResolvedValue({ toMe: [], mine: [], waitingForMe: 0 });
    service.matrix.mockResolvedValue({ cross_unit_task: 'target_department_manager', skill: 'own_department_manager', over_limit: 'organization_admin' });
    service.setMatrix.mockImplementation(async (m) => m);
    service.steps.mockResolvedValue({ cross_unit_task: null, skill: null, over_limit: null });
    service.setSteps.mockImplementation(async (m) => m);
    render(<MemoryRouter><RequestsPage /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText('Skill'), { target: { value: 'organization_admin' } });
    await waitFor(() => expect(service.setMatrix).toHaveBeenCalledWith(expect.objectContaining({ skill: 'organization_admin' })));

    // An earlier step: the manager recommends before the administrator decides.
    fireEvent.change(await screen.findByLabelText('Skill: recommended first by'), { target: { value: 'own_department_manager' } });
    await waitFor(() => expect(service.setSteps).toHaveBeenCalledWith(expect.objectContaining({ skill: 'own_department_manager' })));
  });

  it('says which step a request in two steps waits at, and who recommended it', async () => {
    auth.permissions = [];
    service.list.mockResolvedValue({
      toMe: [],
      mine: [
        {
          id: 'r9', type: 'promotion', status: 'submitted', requesterId: 'me', approverId: 'boss', payload: {}, subject: 'Welder → Lead',
          reason: '', submittedAt: '2026-12-01T09:00:00Z', chain: ['own_department_manager', 'organization_admin'], stage: 1,
          trail: [{ approverId: 'lead', decidedAt: '2026-12-02T09:00:00Z', note: null }],
        },
      ],
      waitingForMe: 0,
    });
    render(<MemoryRouter><RequestsPage /></MemoryRouter>);
    const steps = await screen.findByTestId('request-steps');
    expect(steps.textContent).toContain('step 2 of 2');
    expect(steps.textContent).toContain('recommended by');
  });

  it('a committee request shows the votes against the majority, and a member who voted waits for the others', async () => {
    const voted = request('r3', { committee: ['boss', 'dev', 'x'], votes: [{ userId: 'boss', vote: 'approve', note: null, at: '2026-12-09T09:00:00Z' }] });
    service.list.mockResolvedValue({ toMe: [voted], mine: [], waitingForMe: 0 });
    render(<MemoryRouter><RequestsPage /></MemoryRouter>);
    const row = await screen.findByTestId('request-r3');
    expect(within(row).getByTestId('request-committee').textContent).toContain('Committee: 1 of 2 approvals needed (3 members)');
    await waitFor(() => expect(within(row).getByText(/Bold S approved/)).toBeTruthy());
    expect(within(row).getByText('You have voted; waiting for the other members.')).toBeTruthy();
    expect(within(row).queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('an administrator picks the committee’s members and sees the majority it will need', async () => {
    auth.permissions = ['org:update'];
    service.list.mockResolvedValue({ toMe: [], mine: [], waitingForMe: 0 });
    service.matrix.mockResolvedValue({ skill: 'own_department_manager' });
    service.steps.mockResolvedValue({ skill: null });
    service.committee.mockResolvedValue({ members: [{ id: 'dev', name: 'Dorj B', active: true }] });
    service.setCommittee.mockImplementation(async (ids: string[]) => ({ members: ids.map((id) => ({ id, name: id, active: true })) }));
    render(<MemoryRouter><RequestsPage /></MemoryRouter>);
    const committee = await screen.findByRole('group', { name: 'Committee' });
    await waitFor(() => expect((within(committee).getByLabelText('Dorj B') as HTMLInputElement).checked).toBe(true));
    fireEvent.click(within(committee).getByLabelText('Bold S'));
    expect(screen.getByText('2 of 2 must approve')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save members' }));
    await waitFor(() => expect(service.setCommittee).toHaveBeenCalledWith(['dev', 'boss']));
    expect(await screen.findByText('Committee saved: 2 members.')).toBeTruthy();
  });
});
