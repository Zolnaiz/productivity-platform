/**
 * Unit test for AuditTemplatesPage.tsx: walking a checklist at a desk - the score as it is answered, the layer that
 * opens its own checklist, what is sent and said on submit, the follow-up for a failing run, and the library filters.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuditTemplatesPage from './AuditTemplatesPage';

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  getAuditTemplates: vi.fn(),
  getAuditRuns: vi.fn(),
  createAuditRun: vi.fn(),
  raiseAuditFollowUp: vi.fn(),
  getPlan: vi.fn(),
}));

const auth = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../contexts/AuthContext', () => {
  auth.value = { hasPermission: (permission: string) => mocks.permissions.has(permission) };
  return { useAuth: () => auth.value };
});
vi.mock('../services/operations.service', () => ({
  operationsService: {
    getAuditTemplates: mocks.getAuditTemplates,
    getAuditRuns: mocks.getAuditRuns,
    createAuditRun: mocks.createAuditRun,
    raiseAuditFollowUp: mocks.raiseAuditFollowUp,
  },
}));
vi.mock('../services/fiveSLayout.service', () => ({ fiveSLayoutService: { getPlan: mocks.getPlan } }));
// Adding templates from the library is FiveSTemplateLibrary.test.tsx; here it only has to appear for the right people.
vi.mock('../components/fives/FiveSTemplateLibrary', () => ({ default: () => <section data-testid="library" /> }));

const office = {
  id: 'office',
  title: 'Office 5S',
  description: 'Desks and shared shelves',
  category: 'five_s',
  industry: 'Office',
  questions: [
    { id: 'q1', text: 'Is the desk clear?', type: 'yes_no' },
    { id: 'q2', text: 'How well are things labelled?', type: 'score', maxScore: 4 },
    { id: 'q3', text: 'Anything to note?', type: 'text' },
  ],
};
const floor = {
  id: 'floor',
  title: 'Shop floor safety',
  description: 'Walkways and guards',
  category: 'safety',
  industry: 'Manufacturing',
  questions: [{ id: 'f1', text: 'Are the walkways clear?', type: 'yes_no' }],
};

/** Answers a question by its button, as on the phone. */
const answer = (question: string, value: string) =>
  fireEvent.click(within(screen.getByRole('group', { name: question })).getByRole('button', { name: value }));

const renderPage = async () => {
  render(<AuditTemplatesPage />);
  await screen.findByRole('option', { name: 'Office 5S' });
};

describe('AuditTemplatesPage', () => {
  beforeEach(() => {
    mocks.permissions = new Set(['audits:create', 'tasks:create']);
    Object.values(mocks).forEach((mock) => typeof mock === 'function' && mock.mockReset());
    mocks.getAuditTemplates.mockResolvedValue([office, floor]);
    mocks.getAuditRuns.mockResolvedValue([]);
    mocks.getPlan.mockResolvedValue({
      zones: [{ id: 'z1', code: 'A03', name: 'Storage' }],
      auditTiers: [
        { tier: 1, name: 'Daily check', frequency: 'daily' },
        { tier: 2, name: 'Weekly floor walk', frequency: 'weekly', templateId: 'floor' },
      ],
    });
    mocks.createAuditRun.mockImplementation(async (run) => ({ ...run, id: 'run-9' }));
    mocks.raiseAuditFollowUp.mockResolvedValue({});
  });

  it('counts the templates, the industries and needs they cover, and the runs', async () => {
    mocks.getAuditRuns.mockResolvedValue([{ id: 'r1', templateId: 'office', score: 90, location: 'A03 - Storage' }]);
    await renderPage();

    const figure = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
    expect(figure('Templates')).toBe('2');
    expect(figure('Industries')).toBe('2');
    expect(figure('Categories')).toBe('2');
    expect(figure('Audit runs')).toBe('1');
  });

  it('scores the checklist as it is answered, the way the phone does', async () => {
    await renderPage();
    expect(screen.getByText('0%')).toBeTruthy();

    answer('Is the desk clear?', 'Yes');
    answer('How well are things labelled?', '2');

    // (1 + 2) of (1 + 4) possible; the free-text answer carries no points.
    expect(screen.getByText('60%')).toBeTruthy();
  });

  it('opens the checklist a layer names when that layer is chosen', async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText('Audit layer'), { target: { value: '2' } });

    expect((screen.getByLabelText('Template') as HTMLSelectElement).value).toBe('floor');
    expect(screen.getByRole('group', { name: 'Are the walkways clear?' })).toBeTruthy();
  });

  it('sends a run for a zone and its layer, and says the area map was updated when it passes', async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText('Audit layer'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('5S zone'), { target: { value: 'z1' } });
    answer('Is the desk clear?', 'Yes');
    answer('How well are things labelled?', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Submit audit' }));

    await waitFor(() => expect(mocks.createAuditRun).toHaveBeenCalled());
    expect(mocks.createAuditRun.mock.calls[0][0]).toMatchObject({
      templateId: 'office',
      zoneId: 'z1',
      tier: 1,
      location: 'A03 - Storage',
      score: 100,
      status: 'submitted',
    });
    expect(await screen.findByText('Audit submitted. A03 - Storage updated on the area map.')).toBeTruthy();
  });

  it('says corrective work was raised when a run fails, and offers to chase it again from the list', async () => {
    await renderPage();

    answer('Is the desk clear?', 'No');
    answer('How well are things labelled?', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Submit audit' }));

    expect(await screen.findByText('Corrective action task created for Office 5S.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create corrective task' }));
    // By the server's id: a made-up one named no run, and the chase was refused.
    await waitFor(() => expect(mocks.raiseAuditFollowUp).toHaveBeenCalledWith('run-9'));
  });

  it('answers nothing for the person, and sends nothing until they have', async () => {
    // The sliders stood at 0 and the choices at "No", which read as answers: an untouched form went in as 0 %.
    await renderPage();
    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Submit audit' }));

    expect(screen.getByRole('alert').textContent).toBe('2 questions are not answered yet.');
    expect(mocks.createAuditRun).not.toHaveBeenCalled();
  });

  it('does not list a run the server refused, and keeps its answers to send again', async () => {
    mocks.createAuditRun.mockRejectedValue(new Error('refused'));
    await renderPage();

    answer('Is the desk clear?', 'Yes');
    answer('How well are things labelled?', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Submit audit' }));

    await waitFor(() => expect(mocks.createAuditRun).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Submit audit' }).hasAttribute('disabled')).toBe(false));
    expect(screen.getByText('Audit runs').nextElementSibling?.textContent).toBe('0');
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(2);
    expect(screen.queryByText(/Corrective action task created/)).toBeNull();
  });

  it('does not claim a follow-up was raised when raising it fails', async () => {
    mocks.getAuditRuns.mockResolvedValue([{ id: 'r1', templateId: 'office', score: 40, location: 'A03 - Storage' }]);
    mocks.raiseAuditFollowUp.mockRejectedValue(new Error('offline'));
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Create corrective task' }));

    await waitFor(() => expect(mocks.raiseAuditFollowUp).toHaveBeenCalledWith('r1'));
    expect(screen.queryByText(/Corrective action task created/)).toBeNull();
  });

  it('filters the library by industry and by need, and picks a template from it', async () => {
    await renderPage();
    // A library entry is a button carrying the template's title; the same title is also an option in the form.
    const entry = (title: string) => screen.queryByRole('button', { name: new RegExp(title) });

    fireEvent.change(screen.getByLabelText('Industry'), { target: { value: 'Manufacturing' } });
    expect(entry('Office 5S')).toBeNull();
    fireEvent.click(entry('Shop floor safety') as HTMLElement);
    expect((screen.getByLabelText('Template') as HTMLSelectElement).value).toBe('floor');

    fireEvent.change(screen.getByLabelText('Business need'), { target: { value: 'five_s' } });
    expect(screen.getByText('No audit template matches the selected filters.')).toBeTruthy();
  });

  it('shows a reader the library and the results, with nothing to fill in or raise', async () => {
    mocks.permissions = new Set();
    render(<AuditTemplatesPage />);
    expect(await screen.findByRole('button', { name: /Office 5S/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Submit audit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create corrective task' })).toBeNull();
    expect(screen.getByText('Recent audit runs')).toBeTruthy();
  });

  it('offers the template library only to people who may add templates', async () => {
    await renderPage();
    expect(screen.queryByTestId('library')).toBeNull();
  });

  it('says so when the checklists cannot be loaded', async () => {
    mocks.getPlan.mockRejectedValue(new Error('offline'));
    render(<AuditTemplatesPage />);

    expect(await screen.findByText('Could not load audit templates.')).toBeTruthy();
  });
});
