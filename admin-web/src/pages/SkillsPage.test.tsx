/** Unit test for SkillsPage.tsx: catalogue by group, a position's needs saved, gaps and training needs, the search. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SkillsPage from './SkillsPage';

const service = vi.hoisted(() => ({
  catalog: vi.fn(),
  addToCatalog: vi.fn(),
  removeFromCatalog: vi.fn(),
  positions: vi.fn(),
  setPosition: vi.fn(),
  gaps: vi.fn(),
  search: vi.fn(),
  proposeGrade: vi.fn(),
  levels: vi.fn(),
  setLevels: vi.fn(),
  descriptionTemplate: vi.fn(),
  setDescriptionTemplate: vi.fn(),
}));
const auth = vi.hoisted(() => ({ permissions: ['org:update'] as string[] }));
vi.mock('../services/skills.service', () => ({ skillsService: service }));
vi.mock('../services/people.service', () => ({
  peopleService: { getMembers: vi.fn().mockResolvedValue([{ id: 'u1', firstName: 'Bat', lastName: 'D', email: '' }]) },
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => auth.permissions.includes(p) }) }));

const renderPage = () => render(<MemoryRouter><SkillsPage /></MemoryRouter>);

describe('SkillsPage', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.catalog.mockResolvedValue([{ id: 's1', name: 'Welding', group: 'B', description: '' }]);
    service.positions.mockResolvedValue([{ position: 'Welder', requirements: [{ name: 'Welding', level: 4 }] }]);
    service.gaps.mockResolvedValue({
      people: [{ userId: 'u1', position: 'Welder', gaps: [{ name: 'Welding', required: 4, current: 2, gap: 2 }] }],
      needs: [{ name: 'Welding', people: ['u1'], totalGap: 2 }],
    });
    service.levels.mockResolvedValue([1, 2, 3, 4, 5].map((level) => ({ level, title: `Q${level}`, knowledge: '', duties: '', authority: '', responsibility: '' })));
    service.descriptionTemplate.mockResolvedValue({ sections: [] });
    auth.permissions = ['org:update'];
  });

  it('lists the catalogue by group and asks before removing', async () => {
    renderPage();
    const technical = await screen.findByRole('region', { name: 'Professional / technical' });
    expect(within(technical).getByText('Welding')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Welding' }));
    expect(service.removeFromCatalog).not.toHaveBeenCalled();
    expect(screen.getByText(/Everybody keeps the level they have/)).toBeTruthy();
  });

  it('edits what a position needs', async () => {
    service.setPosition.mockResolvedValue([{ position: 'Welder', requirements: [{ name: 'Welding', level: 5 }] }]);
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'Positions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Level'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(service.setPosition).toHaveBeenCalledWith('Welder', [{ name: 'Welding', level: 5 }], { jobFamily: null, description: '', minQLevel: null, minYears: null, minRating: null, requiredCertificates: [], requiredTrainings: [] }),
    );
  });

  it('keeps what a position has when only its skills are edited', async () => {
    service.positions.mockResolvedValue([
      { position: 'Welder', requirements: [{ name: 'Welding', level: 4 }], jobFamily: 'Production', description: 'Purpose: weld', minYears: 2, requiredCertificates: ['Crane'] },
    ]);
    service.setPosition.mockResolvedValue([]);
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'Positions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(service.setPosition).toHaveBeenCalledWith('Welder', [{ name: 'Welding', level: 4 }], {
        jobFamily: 'Production', description: 'Purpose: weld', minQLevel: null, minYears: 2, minRating: null, requiredCertificates: ['Crane'], requiredTrainings: [],
      }),
    );
  });

  it('starts a description from the template, says what one lacks, and saves the headings', async () => {
    service.descriptionTemplate.mockResolvedValue({ sections: ['Purpose', 'Main duties'] });
    service.positions.mockResolvedValue([{ position: 'Welder', requirements: [], description: '', missingSections: ['Purpose', 'Main duties'] }]);
    service.setDescriptionTemplate.mockResolvedValue({ sections: ['Purpose', 'Main duties', 'Requirements'] });
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'Positions' }));
    expect(await screen.findByText('Description lacks: Purpose, Main duties')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start from the template' }));
    expect((screen.getByLabelText('Job description') as HTMLTextAreaElement).value).toBe('Purpose:\n\nMain duties:\n');

    const template = within(screen.getByTestId('description-template')).getByRole('textbox') as HTMLTextAreaElement;
    expect(template.value).toBe('Purpose\nMain duties');
    fireEvent.change(template, { target: { value: 'Purpose\nMain duties\nRequirements' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));
    await waitFor(() => expect(service.setDescriptionTemplate).toHaveBeenCalledWith(['Purpose', 'Main duties', 'Requirements']));
  });

  it('shows gaps with training needs, and finds who can', async () => {
    service.search.mockResolvedValue([{ userId: 'u1', level: 4 }]);
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'Gaps' }));
    expect(within(await screen.findByTestId('training-needs')).getByText('1 people')).toBeTruthy();
    expect(await screen.findByText('Welding 2/4')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Who can' }));
    fireEvent.change(screen.getByLabelText('Skill'), { target: { value: 'Welding' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    await waitFor(() => expect(service.search).toHaveBeenCalledWith('Welding', 3));
    expect(within(await screen.findByTestId('skill-search-results')).getByText('Bat D')).toBeTruthy();
  });

  it('a manager proposes a grade: the score and band show before it is sent (PLAN_V2 M5 example: 3.55, G4)', async () => {
    auth.permissions = ['people:update'];
    service.proposeGrade.mockResolvedValue([{ position: 'Welder', requirements: [], gradeScore: 3.55, gradeBand: 'G4', gradeStatus: 'proposed' }]);
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'Positions' }));
    const grade = await screen.findByRole('region', { name: 'Grade of Welder' });
    const set = (label: string, value: string) => fireEvent.change(within(grade).getByLabelText(new RegExp(`^${label}`)), { target: { value } });
    set('Knowledge', '4');
    set('Complexity', '3');
    set('Scope of responsibility', '4');
    set('Decision authority', '3');
    set('Experience', '3');
    set('Impact', '4');
    expect(within(grade).getByTestId('grade-preview').textContent).toContain('Score 3.55 → G4');
    fireEvent.click(within(grade).getByRole('button', { name: 'Propose this grade' }));
    await waitFor(() =>
      expect(service.proposeGrade).toHaveBeenCalledWith('Welder', { knowledge: 4, complexity: 3, scope: 4, authority: 3, experience: 3, impact: 4 }),
    );
  });

  it('an administrator writes what each level Q1-Q5 stands for', async () => {
    service.setLevels.mockImplementation(async (levels) => levels);
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: 'Levels Q1–Q5' }));
    fireEvent.change((await screen.findAllByLabelText('Duties'))[2], { target: { value: 'Runs a line alone' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(service.setLevels.mock.calls[0][0][2]).toMatchObject({ level: 3, duties: 'Runs a line alone' }));
  });
});
