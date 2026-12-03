/** Unit test for ProjectTemplates.tsx: starting a project from a template, and saving a plan as one. */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FromTemplateButton, SaveAsTemplateButton } from './ProjectTemplates';

const templates = vi.hoisted(() => ({
  templatesAvailable: vi.fn(() => true),
  list: vi.fn(),
  saveFrom: vi.fn(),
  apply: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('../../services/projectTemplate.service', () => ({ projectTemplateService: templates }));

const kitchen = { id: 't1', name: 'Kitchen fit-out', steps: 7, phases: ['Design', 'Build'] };

describe('ProjectTemplates', () => {
  beforeEach(() => vi.clearAllMocks());

  it('starts a project from a template on the chosen day and opens its plan', async () => {
    templates.list.mockResolvedValue([kitchen]);
    templates.apply.mockResolvedValue({ projectId: 'p9', name: 'Kitchen 2', phases: 2, steps: 7, startDate: '2027-01-04', dueDate: null });
    render(
      <MemoryRouter initialEntries={['/projects']}>
        <Routes>
          <Route path="/projects" element={<FromTemplateButton />} />
          <Route path="/projects/:id/plan" element={<p>plan page</p>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'From a template' }));
    expect(await screen.findByText('Kitchen fit-out')).toBeTruthy();
    expect(screen.getByText(/2 phases, 7 steps · Design → Build/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Kitchen 2' } });
    fireEvent.change(screen.getByLabelText('Start day'), { target: { value: '2027-01-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByText('plan page')).toBeTruthy();
    expect(templates.apply).toHaveBeenCalledWith('t1', { name: 'Kitchen 2', startDate: '2027-01-04' });
  });

  it('saves the plan under a name and says how many steps it kept', async () => {
    templates.saveFrom.mockResolvedValue({ ...kitchen, id: 't2' });
    render(<SaveAsTemplateButton projectId="p1" projectName="Kitchen fit-out" />);

    fireEvent.click(screen.getByRole('button', { name: 'Save as template' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));

    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Saved "Kitchen fit-out" with 7 steps.');
    expect(templates.saveFrom).toHaveBeenCalledWith('p1', 'Kitchen fit-out');
  });

  it('is not offered where templates cannot be kept', () => {
    templates.templatesAvailable.mockReturnValue(false);
    const { container } = render(<SaveAsTemplateButton projectId="p1" projectName="x" />);
    expect(container.textContent).toBe('');
  });
});
