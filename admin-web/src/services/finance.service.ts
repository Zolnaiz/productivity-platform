/**
 * API client for expenses.
 */
import { ExpenseItem } from '../types/finance.types';
import { get, isDemoMode, localId, patch, post, shouldUseDemoFallback } from './api';

/** The demo workspace's signed-in person (contexts/AuthContext). */
const DEMO_USER_ID = 'u1';

const expenseKey = 'productivity-demo-expenses';

const defaultExpenses: ExpenseItem[] = [
  {
    id: 'ex-1',
    projectId: 'p1',
    title: 'Dashboard reporting tools',
    category: 'software',
    amount: 450000,
    status: 'approved',
    expenseDate: '2026-06-10',
    // The demo's signed-in person (AuthContext's demo user), as the server
    // records whoever is signed in.
    submittedBy: DEMO_USER_ID,
    note: 'Reporting and export preparation.',
  },
  {
    id: 'ex-2',
    projectId: 'p2',
    title: '5S floor labels',
    category: 'materials',
    amount: 180000,
    status: 'submitted',
    expenseDate: '2026-06-12',
    submittedBy: 'Quality Manager',
    note: 'Visual management materials for audit actions.',
  },
];

const readExpenses = (): ExpenseItem[] => {
  const stored = localStorage.getItem(expenseKey);
  if (stored) {
    try {
      return JSON.parse(stored) as ExpenseItem[];
    } catch {
      localStorage.removeItem(expenseKey);
    }
  }
  localStorage.setItem(expenseKey, JSON.stringify(defaultExpenses));
  return defaultExpenses;
};

const writeExpenses = (items: ExpenseItem[]) => {
  localStorage.setItem(expenseKey, JSON.stringify(items));
  return items;
};

/** The server's data; the demo's (read only when needed) in demo mode or where a dev build has no server. */
const fallback = async <T>(request: () => Promise<T>, demoData: () => T): Promise<T> => {
  if (isDemoMode()) return demoData();
  try {
    return await request();
  } catch (error) {
    if (!shouldUseDemoFallback(error)) {
      // The server's own answer (403, 400, 404…), so the page can say what it
      // said; a new Error here made every refusal read as "offline".
      throw error;
    }
    return demoData();
  }
};

export const financeService = {
  getExpenses: () => fallback<ExpenseItem[]>(() => get('/expenses'), readExpenses),
  /** The server records who submitted it; the demo has one person to name. */
  createExpense: (data: Omit<ExpenseItem, 'id' | 'submittedBy'>) => {
    if (!isDemoMode()) {
      return post<ExpenseItem>('/expenses', data);
    }

    const item: ExpenseItem = { ...data, submittedBy: DEMO_USER_ID, id: localId('local-expense') };
    writeExpenses([item, ...readExpenses()]);
    return Promise.resolve(item);
  },
  updateExpense: (id: string, data: Partial<ExpenseItem>) => {
    if (!isDemoMode()) {
      return patch<ExpenseItem>(`/expenses/${id}`, data);
    }

    const current = readExpenses();
    const before = current.find((expense) => expense.id === id);
    // As on the server (SELF_REVIEW): nobody approves or rejects their own claim.
    const deciding = data.status === 'approved' || data.status === 'rejected';
    if (deciding && before && data.status !== before.status && before.submittedBy === DEMO_USER_ID) {
      return Promise.reject({ response: { status: 403, data: { errorCode: 'SELF_REVIEW' } } });
    }
    const updated = current.map((expense) => (expense.id === id ? { ...expense, ...data } : expense));
    writeExpenses(updated);
    return Promise.resolve(updated.find((expense) => expense.id === id) as ExpenseItem);
  },
};
