/** Unit test for LoginPage.tsx: LoginPage. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const authMocks = vi.hoisted(() => ({
  login: vi.fn(),
  loginDemo: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  demoEnabled: true,
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => authMocks,
}));

vi.mock('../services/api', () => ({
  isDemoEnabled: () => apiMocks.demoEnabled,
}));

// Shows where the sign-in sent the person, query included.
const TasksProbe = () => {
  const location = useLocation();
  return <div>Tasks page {location.search}</div>;
};

const renderLogin = (from?: { pathname: string; search?: string; hash?: string }) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: from ? { from } : undefined }]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<div>Dashboard page</div>} />
        <Route path="/tasks" element={<TasksProbe />} />
      </Routes>
    </MemoryRouter>,
  );

describe('LoginPage', () => {
  beforeEach(() => {
    authMocks.login.mockReset();
    authMocks.loginDemo.mockReset();
    apiMocks.demoEnabled = true;
  });

  it('opens the demo workspace when demo mode is enabled', async () => {
    renderLogin();

    await userEvent.click(screen.getByRole('button', { name: 'Open demo workspace' }));

    expect(authMocks.loginDemo).toHaveBeenCalledTimes(1);
    // Waited for rather than read straight after the click: the navigation
    // happens once the sign-in promise resolves, so reading synchronously
    // passes or fails depending on how busy the machine is. It failed on a
    // loaded run of the whole suite, which is the only way anybody would have
    // found out.
    expect(await screen.findByText('Dashboard page')).toBeTruthy();
  });

  it('hides the demo workspace action when demo mode is disabled', () => {
    apiMocks.demoEnabled = false;

    renderLogin();

    expect(screen.queryByRole('button', { name: 'Open demo workspace' })).toBeNull();
  });

  it('fills in the seed account only where the demo is on', () => {
    apiMocks.demoEnabled = false;

    renderLogin();

    expect(screen.queryByDisplayValue('owner@example.com')).toBeNull();
    expect(screen.queryByDisplayValue('Password123')).toBeNull();
  });

  it('signs in once however often the form is sent while it is on its way', async () => {
    authMocks.login.mockReturnValue(new Promise(() => undefined));
    renderLogin();

    const form = screen.getByRole('button', { name: 'Sign in' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(authMocks.login).toHaveBeenCalledTimes(1);
  });

  it('returns to the page that asked for a sign-in', async () => {
    authMocks.login.mockResolvedValue(undefined);
    renderLogin({ pathname: '/tasks', search: '?status=open' });

    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    expect(await screen.findByText('Tasks page ?status=open')).toBeTruthy();
  });

  it('goes to the dashboard when nothing asked for the sign-in', async () => {
    authMocks.login.mockResolvedValue(undefined);
    renderLogin();

    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    expect(await screen.findByText('Dashboard page')).toBeTruthy();
  });
});
