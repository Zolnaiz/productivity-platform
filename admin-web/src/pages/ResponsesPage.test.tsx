/**
 * Unit test for ResponsesPage.tsx: filling in a checklist (whose it is, its score), the review queue and its
 * filter, and turning a low score into improvement work.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ResponsesPage from './ResponsesPage';

const mocks = vi.hoisted(() => ({
  getResponses: vi.fn(),
  getTemplates: vi.fn(),
  createResponse: vi.fn(),
  reviewResponse: vi.fn(),
  createTask: vi.fn(),
}));

const auth = vi.hoisted(() => ({ value: { user: { id: 'me', name: 'Saraa B' } } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth.value }));
vi.mock('../services/assessment.service', () => ({
  assessmentService: {
    getResponses: mocks.getResponses,
    getTemplates: mocks.getTemplates,
    createResponse: mocks.createResponse,
    reviewResponse: mocks.reviewResponse,
  },
}));
vi.mock('../services/operations.service', () => ({ operationsService: { createTask: mocks.createTask } }));

const safety = {
  id: 'safety',
  title: 'Daily safety check',
  description: 'Before the shift starts',
  status: 'published',
  industry: 'Manufacturing',
  questions: [
    { id: 'q1', text: 'Guards in place?', type: 'yes_no' },
    { id: 'q2', text: 'Housekeeping', type: 'score', maxScore: 4 },
    { id: 'q3', text: 'Comments', type: 'text' },
  ],
};
const draft = { ...safety, id: 'draft', title: 'Unpublished draft', status: 'draft', questions: [] };

const response = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  templateId: 'safety',
  respondent: 'Bold T',
  department: 'Assembly',
  status: 'submitted',
  score: 60,
  submittedAt: '2026-12-01 08:10',
  answers: [],
  ...over,
});

// The figure under a card's label; "Responses" is also the page's heading, which is not a <div>.
const figure = (label: string) =>
  screen.getAllByText(label).find((element) => element.tagName === 'DIV')?.nextElementSibling?.textContent;
const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

describe('ResponsesPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getResponses.mockResolvedValue([]);
    // The draft is listed first; the form still opens on the published one.
    mocks.getTemplates.mockResolvedValue([draft, safety]);
    mocks.createTask.mockResolvedValue({});
  });

  it('opens the form on a published checklist, filled in as the person signed in', async () => {
    render(<ResponsesPage />);

    expect(await screen.findByText('Guards in place?')).toBeTruthy();
    expect((screen.getByLabelText('Template') as HTMLSelectElement).value).toBe('safety');
    expect((screen.getByLabelText('Respondent') as HTMLInputElement).value).toBe('Saraa B');
    expect((screen.getByLabelText('Department') as HTMLInputElement).value).toBe('');
  });

  it('scores the answers and sends them in the shape each question takes', async () => {
    mocks.createResponse.mockImplementation(async (payload) => ({ id: 'new', ...payload }));
    render(<ResponsesPage />);
    await screen.findByText('Guards in place?');

    fireEvent.change(screen.getByLabelText('Guards in place?'), { target: { value: 'yes' } });
    fireEvent.change(screen.getByLabelText('Housekeeping'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Comments'), { target: { value: 'Ladder by door 2' } });
    expect(screen.getByText('Score: 3/4')).toBeTruthy();
    expect(screen.getAllByText('80%').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Submit response' }));

    await waitFor(() => expect(mocks.createResponse).toHaveBeenCalled());
    expect(mocks.createResponse.mock.calls[0][0]).toMatchObject({
      templateId: 'safety',
      respondent: 'Saraa B',
      // No department typed: the checklist's industry, rather than an invented one.
      department: 'Manufacturing',
      status: 'submitted',
      score: 80,
      answers: [
        { questionId: 'q1', value: true },
        { questionId: 'q2', value: 3 },
        { questionId: 'q3', value: 'Ladder by door 2' },
      ],
    });
    expect(await screen.findByText('Response submitted with a 80% score.')).toBeTruthy();
    expect(figure('Responses')).toBe('1');
  });

  it('counts the queue and narrows it by status or by department', async () => {
    mocks.getResponses.mockResolvedValue([
      response(),
      response({ id: 'r2', respondent: 'Tuya D', department: 'Warehouse', status: 'reviewed', score: 90 }),
    ]);
    render(<ResponsesPage />);
    await screen.findByText('Bold T');

    expect(figure('Responses')).toBe('2');
    expect(figure('Average score')).toBe('75%');

    const filter = screen.getByLabelText('Filter responses');
    fireEvent.change(filter, { target: { value: 'reviewed' } });
    expect(screen.queryByText('Bold T')).toBeNull();
    expect(screen.getByText('Tuya D')).toBeTruthy();

    fireEvent.change(filter, { target: { value: 'Assembly' } });
    expect(screen.getByText('Bold T')).toBeTruthy();
    expect(screen.queryByText('Tuya D')).toBeNull();

    fireEvent.change(filter, { target: { value: 'rejected' } });
    expect(screen.getByText('No responses match this filter')).toBeTruthy();
  });

  it('marks a response reviewed, after which it is no longer offered', async () => {
    mocks.getResponses.mockResolvedValue([response()]);
    mocks.reviewResponse.mockImplementation(async (id, status) => response({ id, status }));
    render(<ResponsesPage />);
    await screen.findByText('Bold T');

    fireEvent.click(within(rowOf('Bold T')).getByRole('button', { name: 'Mark reviewed' }));

    await waitFor(() => expect(mocks.reviewResponse).toHaveBeenCalledWith('r1', 'reviewed'));
    await waitFor(() => expect(within(rowOf('Bold T')).queryByRole('button', { name: 'Mark reviewed' })).toBeNull());
  });

  it('raises improvement work for a low score, urgent below 75%', async () => {
    mocks.getResponses.mockResolvedValue([response()]);
    render(<ResponsesPage />);
    await screen.findByText('Bold T');

    fireEvent.click(within(rowOf('Bold T')).getByRole('button', { name: 'Create task' }));

    await waitFor(() =>
      expect(mocks.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Improve the response score: Daily safety check',
          description: 'Bold T scored 60%. Review the answers and assign improvement work.',
          priority: 'high',
          status: 'todo',
        }),
      ),
    );
    expect(await screen.findByText('Improvement task created from the response.')).toBeTruthy();
  });

  it('offers no improvement task for a response that met the mark', async () => {
    mocks.getResponses.mockResolvedValue([response({ score: 90 })]);
    render(<ResponsesPage />);
    await screen.findByText('Bold T');

    expect(within(rowOf('Bold T')).queryByRole('button', { name: 'Create task' })).toBeNull();
  });

  it('keeps the queue as it was when the server refuses a change', async () => {
    mocks.getResponses.mockResolvedValue([response()]);
    mocks.reviewResponse.mockRejectedValue(new Error('refused'));
    mocks.createTask.mockRejectedValue(new Error('refused'));
    render(<ResponsesPage />);
    await screen.findByText('Bold T');

    fireEvent.click(within(rowOf('Bold T')).getByRole('button', { name: 'Reject' }));
    fireEvent.click(within(rowOf('Bold T')).getByRole('button', { name: 'Create task' }));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalled());
    expect(within(rowOf('Bold T')).getByRole('button', { name: 'Reject' })).toBeTruthy();
    expect(screen.queryByText('Improvement task created from the response.')).toBeNull();
  });
});
