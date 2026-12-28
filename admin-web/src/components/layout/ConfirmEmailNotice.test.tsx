/** Unit test for ConfirmEmailNotice.tsx: shown to whom the server asks, and says whether the mail went out. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmEmailNotice from './ConfirmEmailNotice';

const mocks = vi.hoisted(() => ({ resend: vi.fn(), user: { email: 'owner@example.mn', needsEmailConfirmation: true } }));
vi.mock('../../services/auth.service', () => ({ authService: { resendEmailConfirmation: mocks.resend } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));

describe('ConfirmEmailNotice', () => {
  beforeEach(() => {
    mocks.resend.mockReset();
    mocks.user.needsEmailConfirmation = true;
  });

  it('stays away from everybody else', () => {
    mocks.user.needsEmailConfirmation = false;
    render(<ConfirmEmailNotice />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each([[true, /on its way/], [false, /could not be sent/]])('names the address and says how sending again went (%s)', async (sent, said) => {
    mocks.resend.mockResolvedValue(sent);
    render(<ConfirmEmailNotice />);
    expect(screen.getByRole('status').textContent).toContain('owner@example.mn');
    fireEvent.click(screen.getByRole('button', { name: 'Send the email again' }));
    expect(await screen.findByText(said)).toBeTruthy();
  });
});
