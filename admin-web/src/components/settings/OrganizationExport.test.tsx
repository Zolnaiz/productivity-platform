/** Unit test for OrganizationExport.tsx: taking the organization's data away. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrganizationExport from './OrganizationExport';

const mocks = vi.hoisted(() => ({ download: vi.fn() }));

vi.mock('../../services/organizationExport.service', () => ({ organizationExportService: { download: mocks.download } }));

describe("taking the organization's data away", () => {
  beforeEach(() => {
    mocks.download.mockReset();
  });

  it('says what is left out, and cannot be started twice at once', async () => {
    let finish = () => {};
    mocks.download.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<OrganizationExport />);
    expect(screen.getByText(/private notes/)).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Download the data' }));
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    finish();
    expect(await screen.findByRole('status')).toBeTruthy();
  });

  it('says so when the download breaks, and offers it again', async () => {
    mocks.download.mockRejectedValue(new Error('Network Error'));
    render(<OrganizationExport />);

    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false);
  });
});
