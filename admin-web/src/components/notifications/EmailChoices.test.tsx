/** Unit test for EmailChoices.tsx: turning a kind of e-mail off, and the kinds that cannot be. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import EmailChoices from './EmailChoices';

const service = vi.hoisted(() => ({ emailChoices: vi.fn(), setEmailChoices: vi.fn() }));
vi.mock('../../services/notification.service', () => ({ notificationService: service }));

describe('EmailChoices', () => {
  it('turns tasks off; requests are ticked and locked', async () => {
    const rows = [
      { category: 'tasks', email: true, locked: false },
      { category: 'requests', email: true, locked: true },
    ];
    service.emailChoices.mockResolvedValue(rows);
    service.setEmailChoices.mockResolvedValue([{ ...rows[0], email: false }, rows[1]]);
    render(<EmailChoices />);

    const requests = (await screen.findByLabelText(/Requests for my decision/)) as HTMLInputElement;
    expect(requests.disabled).toBe(true);
    expect(requests.checked).toBe(true);

    fireEvent.click(screen.getByLabelText(/Work given to me/));
    await waitFor(() => expect(service.setEmailChoices).toHaveBeenCalledWith({ tasks: false }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });

  it('puts the tick back when the change is refused', async () => {
    service.emailChoices.mockResolvedValue([{ category: 'tasks', email: true, locked: false }]);
    service.setEmailChoices.mockRejectedValue(new Error('refused'));
    render(<EmailChoices />);

    const tasks = (await screen.findByLabelText(/Work given to me/)) as HTMLInputElement;
    fireEvent.click(tasks);
    expect(tasks.checked).toBe(false);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(tasks.checked).toBe(true);
  });
});
