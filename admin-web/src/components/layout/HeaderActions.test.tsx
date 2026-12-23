/** Unit test for HeaderActions.tsx: the bell, help and the account menu. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../contexts/ThemeContext';
import HeaderActions, { initialsOf } from './HeaderActions';

const authState = vi.hoisted(() => ({
  user: { name: 'Номин Сүхбат', email: 'nomin@example.com', roles: ['user'] },
  logout: vi.fn().mockResolvedValue(undefined),
}));
const unreadCount = vi.hoisted(() => vi.fn());

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('../../services/notification.service', () => ({ notificationService: { unreadCount } }));

const renderActions = () =>
  render(
    <ThemeProvider>
      <MemoryRouter>
        <HeaderActions />
      </MemoryRouter>
    </ThemeProvider>,
  );

describe('HeaderActions', () => {
  beforeEach(() => {
    unreadCount.mockReset().mockResolvedValue({ unread: 2 });
    authState.logout.mockClear();
  });

  it('says on the bell how many notifications are new, and links to them and to help', async () => {
    renderActions();

    const bell = await screen.findByRole('link', { name: 'Notifications, 2 new' });
    expect(bell.getAttribute('href')).toBe('/notifications');
    expect(screen.getByRole('link', { name: 'Help and feedback' }).getAttribute('href')).toBe('/help');
  });

  it('shows no number when the count cannot be read: a wrong count is worse than none', async () => {
    unreadCount.mockRejectedValue(new Error('offline'));
    renderActions();

    await waitFor(() => expect(unreadCount).toHaveBeenCalled());
    expect(screen.getByRole('link', { name: 'Notifications' }).textContent).toBe('');
  });

  it('keeps the person\'s own controls behind their name, and closes on Escape', async () => {
    renderActions();
    const menu = screen.getByRole('button', { name: 'Номин Сүхбат: account menu' });
    expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull();

    await userEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'My account' }).getAttribute('href')).toBe('/account');

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull();
  });

  it('signs out from the menu', async () => {
    renderActions();
    await userEvent.click(screen.getByRole('button', { name: /account menu/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Logout' }));

    expect(authState.logout).toHaveBeenCalledTimes(1);
  });

  it('makes the avatar from the first two names, or the email when there is no name', () => {
    expect(initialsOf('Номин Сүхбат')).toBe('НС');
    expect(initialsOf('Батбаяр')).toBe('БА');
    expect(initialsOf(undefined, 'it@example.com')).toBe('IT');
  });
});
