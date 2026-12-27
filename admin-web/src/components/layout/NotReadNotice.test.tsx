/** Unit test for NotReadNotice.tsx: shown for a failed read, not for a refusal; gone when the read works or the page changes. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { forgetUnread, noteAnsweredRead, noteFailedRead } from '../../services/unreadData';
import NotReadNotice from './NotReadNotice';

const read = { method: 'get', url: '/tasks' };
const open = () => render(<MemoryRouter><NotReadNotice /><Link to="/other">Other page</Link></MemoryRouter>);

describe('NotReadNotice', () => {
  afterEach(() => act(() => forgetUnread()));

  it('shows for a read the server did not answer and goes when it does', () => {
    open();
    expect(screen.queryByRole('status')).toBeNull();
    act(() => noteFailedRead(read, 500));
    expect(screen.getByRole('status').textContent).toContain('may not be true');
    act(() => noteAnsweredRead(read));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('stays quiet for a refusal and for a save', () => {
    open();
    act(() => {
      noteFailedRead(read, 403);
      noteFailedRead({ method: 'post', url: '/tasks' }, 500);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is gone on the next page', () => {
    open();
    act(() => noteFailedRead(read));
    fireEvent.click(screen.getByText('Other page'));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
