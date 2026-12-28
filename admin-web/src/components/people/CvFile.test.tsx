/** Unit test for CvFile.tsx: the person adds and replaces their CV file; a manager only downloads it. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CvFile from './CvFile';

const service = vi.hoisted(() => ({ get: vi.fn(), upload: vi.fn(), remove: vi.fn(), download: vi.fn() }));
vi.mock('../../services/cvFile.service', () => ({ cvFileService: service, CV_ACCEPT: '.pdf,.docx' }));

const file = { id: 'f1', fileName: 'cv-2026.pdf', mimeType: 'application/pdf', sizeBytes: 1200, createdAt: '2026-12-01T09:00:00Z' };

describe('CvFile', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lets the person add a file and shows it once the server holds it', async () => {
    service.get.mockResolvedValue({ file: null, canChange: true });
    service.upload.mockResolvedValue({ file, canChange: true });
    render(<CvFile userId="u1" />);

    expect(await screen.findByText('No CV file added.')).toBeTruthy();
    const chosen = new File(['%PDF-1.7'], 'cv-2026.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Choose a CV file'), { target: { files: [chosen] } });
    await waitFor(() => expect(service.upload).toHaveBeenCalledWith(chosen));
    expect(await screen.findByText('Download cv-2026.pdf')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace file' })).toBeTruthy();
  });

  it('gives a manager the download only', async () => {
    service.get.mockResolvedValue({ file, canChange: false });
    render(<CvFile userId="u1" />);
    fireEvent.click(await screen.findByText('Download cv-2026.pdf'));
    await waitFor(() => expect(service.download).toHaveBeenCalledWith('u1', file));
    expect(screen.queryByRole('button', { name: 'Remove file' })).toBeNull();
    expect(screen.queryByLabelText('Choose a CV file')).toBeNull();
  });

  it('shows nothing to a manager when there is no file', async () => {
    service.get.mockResolvedValue({ file: null, canChange: false });
    const { container } = render(<CvFile userId="u1" />);
    await waitFor(() => expect(service.get).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="cv-file"]')).toBeNull();
  });

  it('asks before removing the file, which the server keeps no copy of', async () => {
    service.get.mockResolvedValue({ file, canChange: true });
    service.remove.mockResolvedValue({ file: null, canChange: true });
    render(<CvFile userId="u1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove file' }));
    expect(service.remove).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(service.remove).toHaveBeenCalledWith('f1'));
    expect(await screen.findByText('No CV file added.')).toBeTruthy();
  });
});
