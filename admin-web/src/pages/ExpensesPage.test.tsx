/** Unit test for ExpensesPage.tsx: the totals, submitting a claim, and who is offered approving or rejecting one. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExpensesPage from './ExpensesPage';

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  getExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  getProjects: vi.fn(),
  getMembers: vi.fn(),
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'me', name: 'Me Myself' },
    hasPermission: (permission: string) => mocks.permissions.has(permission),
  }),
}));
vi.mock('../services/finance.service', () => ({
  financeService: { getExpenses: mocks.getExpenses, createExpense: mocks.createExpense, updateExpense: mocks.updateExpense },
}));
vi.mock('../services/operations.service', () => ({ operationsService: { getProjects: mocks.getProjects } }));
vi.mock('../services/people.service', () => ({ peopleService: { getMembers: mocks.getMembers } }));

const expense = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  title: 'Safety gloves',
  projectId: 'p1',
  amount: 120000,
  category: 'materials',
  expenseDate: '2026-12-01',
  status: 'submitted',
  submittedBy: 'u7',
  ...over,
});

// The figure under a label in the row of cards at the top.
const figure = (label: string) => screen.getAllByText(label)[0].nextElementSibling?.textContent ?? '';
const digits = (text: string) => text.replace(/\D/g, '');
const rowOf = (title: string) => screen.getByText(title).closest('tr') as HTMLElement;

describe('ExpensesPage', () => {
  beforeEach(() => {
    mocks.permissions = new Set(['expenses:update']);
    Object.values(mocks).forEach((mock) => typeof mock === 'function' && mock.mockReset());
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getProjects.mockResolvedValue([{ id: 'p1', name: 'Line 2 layout' }]);
    mocks.getMembers.mockResolvedValue([{ id: 'u7', firstName: 'Saraa', lastName: 'B', email: 's@example.com' }]);
  });

  it('totals everything, what is approved and what is waiting', async () => {
    mocks.getExpenses.mockResolvedValue([
      expense({ id: 'a', amount: 100000, status: 'approved' }),
      expense({ id: 'b', amount: 20000, status: 'submitted' }),
      expense({ id: 'c', amount: 5000, status: 'rejected' }),
    ]);

    render(<ExpensesPage />);
    await waitFor(() => expect(figure('Records')).toBe('3'));

    expect(digits(figure('Total expenses'))).toBe('125000');
    expect(digits(figure('Approved'))).toBe('100000');
    expect(digits(figure('Waiting approval'))).toBe('20000');
  });

  it('shows each claim with its project, its category in words, and who sent it', async () => {
    mocks.getExpenses.mockResolvedValue([expense()]);

    render(<ExpensesPage />);
    await screen.findByText('Safety gloves');
    const row = rowOf('Safety gloves');

    expect(within(row).getByText('Line 2 layout')).toBeTruthy();
    expect(within(row).getByText('Materials')).toBeTruthy();
    expect(await within(row).findByText('2026-12-01 - Saraa B')).toBeTruthy();
  });

  it('submits a claim against the first project by default and clears the form', async () => {
    mocks.createExpense.mockImplementation(async (payload) => ({ id: 'new', submittedBy: 'me', ...payload }));
    render(<ExpensesPage />);
    await screen.findByText('No expenses submitted');
    await screen.findByRole('option', { name: 'Line 2 layout' });

    fireEvent.change(screen.getByLabelText('Expense title'), { target: { value: 'Taxi to supplier' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'travel' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() =>
      expect(mocks.createExpense).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Taxi to supplier', projectId: 'p1', amount: 12500, category: 'travel', status: 'submitted' }),
      ),
    );
    expect(await screen.findByText('Taxi to supplier')).toBeTruthy();
    expect(within(rowOf('Taxi to supplier')).getByText(/Me Myself/)).toBeTruthy();
    expect((screen.getByLabelText('Expense title') as HTMLInputElement).value).toBe('');
  });

  it('says so when a claim is not saved, and keeps what was typed', async () => {
    mocks.createExpense.mockRejectedValue(new Error('refused'));
    render(<ExpensesPage />);
    await screen.findByText('No expenses submitted');

    fireEvent.change(screen.getByLabelText('Expense title'), { target: { value: 'Taxi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect((await screen.findByRole('alert')).textContent).toBe('The expense was not saved. Check it and try again.');
    expect((screen.getByLabelText('Expense title') as HTMLInputElement).value).toBe('Taxi');
  });

  it('lets a manager approve or reject a claim that is waiting', async () => {
    mocks.getExpenses.mockResolvedValue([expense()]);
    mocks.updateExpense.mockImplementation(async (id, update) => expense({ id, ...update }));
    render(<ExpensesPage />);
    await screen.findByText('Safety gloves');

    fireEvent.click(within(rowOf('Safety gloves')).getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(mocks.updateExpense).toHaveBeenCalledWith('e1', { status: 'approved' }));
    // Approved: only rejecting is left to offer.
    await waitFor(() => expect(within(rowOf('Safety gloves')).queryByRole('button', { name: 'Approve' })).toBeNull());
    expect(within(rowOf('Safety gloves')).getByRole('button', { name: 'Reject' })).toBeTruthy();
  });

  it('offers no decision on one’s own claim, nor to anybody who may not decide claims', async () => {
    mocks.getExpenses.mockResolvedValue([expense({ id: 'mine', title: 'My own taxi', submittedBy: 'me' }), expense()]);
    const { unmount } = render(<ExpensesPage />);
    await screen.findByText('My own taxi');

    expect(within(rowOf('My own taxi')).queryByRole('button')).toBeNull();
    expect(within(rowOf('Safety gloves')).getByRole('button', { name: 'Approve' })).toBeTruthy();
    unmount();

    mocks.permissions = new Set();
    render(<ExpensesPage />);
    await screen.findByText('Safety gloves');

    expect(within(rowOf('Safety gloves')).queryByRole('button')).toBeNull();
  });

  it('records one claim on a double press', async () => {
    mocks.createExpense.mockImplementation(async (payload) => ({ id: 'new', submittedBy: 'me', ...payload }));
    render(<ExpensesPage />);
    await screen.findByText('No expenses submitted');

    const title = screen.getByLabelText('Expense title') as HTMLInputElement;
    fireEvent.change(title, { target: { value: 'Taxi' } });
    fireEvent.submit(title.form!);
    fireEvent.submit(title.form!);

    expect(await screen.findByText('Taxi')).toBeTruthy();
    expect(mocks.createExpense).toHaveBeenCalledTimes(1);
  });
});
