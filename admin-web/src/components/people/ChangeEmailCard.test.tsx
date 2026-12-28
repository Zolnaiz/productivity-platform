/** Unit test for ChangeEmailCard.tsx: the address changes with the password, and a refusal is said. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChangeEmailCard from './ChangeEmailCard';

const mocks = vi.hoisted(() => ({ changeEmail: vi.fn(), refreshUser: vi.fn(), success: vi.fn() }));
vi.mock('../../services/auth.service', () => ({ authService: { changeEmail: mocks.changeEmail } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { email: 'old@example.mn' }, refreshUser: mocks.refreshUser }) }));
vi.mock('react-hot-toast', () => ({ toast: { success: mocks.success } }));

const fill = () => {
  fireEvent.change(screen.getByLabelText(/New email address/), { target: { value: 'new@example.mn' } });
  fireEvent.change(screen.getByLabelText(/Your password/), { target: { value: 'Password123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Change address' }));
};

describe('ChangeEmailCard', () => {
  beforeEach(() => vi.resetAllMocks());

  it('sends the new address with the password and reads the account again', async () => {
    mocks.refreshUser.mockResolvedValue(undefined);
    render(<ChangeEmailCard />);
    expect(screen.getByText(/old@example\.mn/)).toBeTruthy();
    fill();
    await waitFor(() => expect(mocks.refreshUser).toHaveBeenCalled());
    expect(mocks.changeEmail).toHaveBeenCalledWith({ currentPassword: 'Password123', email: 'new@example.mn' });
  });

  it('says why it was refused', async () => {
    mocks.changeEmail.mockRejectedValue({ response: { status: 400, data: { errorCode: 'AUTH_CURRENT_PASSWORD_WRONG' } } });
    render(<ChangeEmailCard />);
    fill();
    expect((await screen.findByRole('alert')).textContent).toMatch(/password/i);
    expect(mocks.success).not.toHaveBeenCalled();
  });
});
