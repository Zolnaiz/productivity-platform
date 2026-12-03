/** Unit test for TypeTemplate.tsx: choose a type, see what would be added, add it. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TypeTemplate from './TypeTemplate';

const service = vi.hoisted(() => ({ types: vi.fn(), preview: vi.fn(), apply: vi.fn() }));
vi.mock('../../services/setup.service', () => ({ setupService: service }));

describe('TypeTemplate', () => {
  it('previews a factory and adds it', async () => {
    service.types.mockResolvedValue([
      { type: 'office', departments: [{ mn: 'Санхүү', en: 'Finance' }] },
      { type: 'factory', departments: [{ mn: 'Үйлдвэрлэл', en: 'Production' }, { mn: 'Чанар', en: 'Quality' }] },
    ]);
    service.preview.mockResolvedValue({ type: 'factory', branches: ['Plant'], departments: ['Production', 'Quality'], skills: [{ name: 'Safety', group: 'A' }], positions: [{ position: 'Operator', jobFamily: 'Production' }] });
    service.apply.mockResolvedValue({ type: 'factory', added: { branches: 1, departments: 2, skills: 1, positions: 1 } });
    render(<TypeTemplate />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Factory' }));
    expect(await screen.findByText('1 position(s): Operator')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add these' }));
    await waitFor(() => expect(service.apply).toHaveBeenCalledWith(expect.objectContaining({ type: 'factory', departments: [0, 1] })));
    expect(await screen.findByText(/Added 1 branch/)).toBeTruthy();
  });
});
