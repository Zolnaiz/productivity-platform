/** Unit test for ConfirmEmailPage.tsx: confirms on a press, never by being opened. */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmEmailPage from './ConfirmEmailPage';

const mocks = vi.hoisted(() => ({ confirmEmail: vi.fn() }));
vi.mock('../services/auth.service', () => ({ authService: { confirmEmail: mocks.confirmEmail } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, refreshUser: vi.fn() }) }));
vi.mock('../components/layout/EntryFrame', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const open = () =>
  render(
    <MemoryRouter initialEntries={['/confirm-email/abc.def.ghi']}>
      <Routes><Route path="/confirm-email/:token" element={<ConfirmEmailPage />} /></Routes>
    </MemoryRouter>,
  );

describe('ConfirmEmailPage', () => {
  beforeEach(() => {
    mocks.confirmEmail.mockReset();
  });

  it('waits for the press, since mail scanners open links too', async () => {
    mocks.confirmEmail.mockResolvedValue(undefined);
    open();
    expect(mocks.confirmEmail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(mocks.confirmEmail).toHaveBeenCalledWith('abc.def.ghi');
  });

  it('says when the link no longer works', async () => {
    mocks.confirmEmail.mockRejectedValue({ response: { status: 400, data: { errorCode: 'EMAIL_CONFIRMATION_INVALID' } } });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert')).textContent).toContain('not valid or has expired');
  });
});
