/** Unit test for FiveSGuidelineRegisters.tsx: FiveSGuidelineRegisters row removal. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FiveSGuidelineRegisters from './FiveSGuidelineRegisters';

const storageKey = 'productivity-demo-5s-guideline-registers';

/*
  Who is reading the page. Rewriting the standard everybody is judged against
  is an administrator's act, and these tests are about the registers rather
  than about that, so the person here may fill them in and nothing more.
*/
const auth = vi.hoisted(() => ({ permissions: ['guidelines:update'] }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { roles: ['user'] },
    hasPermission: (permission: string) => auth.permissions.includes(permission),
  }),
}));

const improvement = {
  id: 'improvement-1',
  area: 'Assembly line',
  responsible: 'Bat',
  recordDate: '2026-09-01',
  whenObserved: 'Morning shift',
  duration: '2 weeks',
  symptomLoss: 'Tools missing from the board',
  rootCause: 'No return rule after a shift',
  teamDecision: 'Shadow board with named slots',
  actionPlan: 'Install by the 15th',
  managementDecision: 'Approved',
  status: 'open',
};

const storedImprovements = () =>
  JSON.parse(localStorage.getItem(storageKey) ?? '{}').improvements as Array<{ id: string }>;

describe('FiveSGuidelineRegisters row removal', () => {
  beforeEach(() => {
    localStorage.clear();
    // Demo mode, so the component reads the local register rather than
    // reaching for an API that is not there.
    localStorage.setItem('demoSession', 'true');
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        improvements: [improvement],
        implementationCards: [],
        assessmentScores: [],
        checklistProgress: [],
        updatedAt: '2026-09-01T00:00:00.000Z',
      }),
    );
  });

  const clickDeleteRow = async () => {
    render(<FiveSGuidelineRegisters />);
    // Awaited: the registers belong to the organization now, so they are
    // fetched rather than read straight out of storage.
    await userEvent.click(await screen.findByRole('button', { name: 'Delete improvement row' }));
  };

  it('shows the registers to a reader with every field asleep and nothing to add', async () => {
    auth.permissions = [];
    render(<FiveSGuidelineRegisters />);
    const remove = await screen.findByRole('button', { name: 'Delete improvement row' });
    auth.permissions = ['guidelines:update'];
    expect(remove.matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add card' })).toBeNull();
  });

  it('asks before removing a row rather than deleting on the first click', async () => {
    await clickDeleteRow();

    const dialog = await screen.findByRole('dialog');

    expect(dialog.textContent).toContain('This cannot be undone');
    expect(storedImprovements()).toHaveLength(1);
  });

  it('keeps the typed-in record when the dialog is cancelled', async () => {
    await clickDeleteRow();
    await screen.findByRole('dialog');

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(storedImprovements()).toHaveLength(1);
    expect(screen.getByDisplayValue('Assembly line')).toBeTruthy();
  });

  it('removes the row from storage once the removal is confirmed', async () => {
    await clickDeleteRow();
    const dialog = await screen.findByRole('dialog');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(storedImprovements()).toHaveLength(0));
    expect(screen.queryByDisplayValue('Assembly line')).toBeNull();
  });
});

describe('FiveSGuidelineRegisters assessment total', () => {
  it('counts only the criteria the standard has now', async () => {
    // A score stays stored when its criterion is taken out of the standard;
    // counting it pushed the total past what anybody could see on the page.
    localStorage.clear();
    localStorage.setItem('demoSession', 'true');
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        improvements: [],
        implementationCards: [],
        assessmentScores: [
          { id: 'policy-1', score: 4, note: '' },
          { id: 'retired-criterion', score: 5, note: '' },
        ],
        checklistProgress: [],
        updatedAt: '2026-09-01T00:00:00.000Z',
      }),
    );

    render(<FiveSGuidelineRegisters />);

    expect(await screen.findByText('4/45')).toBeTruthy();
  });
});
