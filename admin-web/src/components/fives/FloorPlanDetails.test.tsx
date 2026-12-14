/**
 * The plan details form hands every edit back as a partial plan; the editor
 * owns the plan. These tests check each field's change and the plan picker.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FloorPlanDetails from './FloorPlanDetails';
import { CANVAS_WIDTH } from './floorPlanGeometry';
import { FiveSLayoutPlan } from '../../types/fiveS.types';

const plan = (id: string, floor: string): FiveSLayoutPlan =>
  ({ id, name: 'Main map', site: 'Plant', floor, zones: [], objects: [] }) as unknown as FiveSLayoutPlan;

const setup = (plans = [plan('p1', 'Ground'), plan('p2', 'First')]) => {
  const handlers = {
    onOpenPlan: vi.fn(),
    onAddPlan: vi.fn(),
    onRemovePlan: vi.fn(),
    onChange: vi.fn(),
  };
  render(<FloorPlanDetails plan={plans[0]} plans={plans} metresPerUnit={0.05} {...handlers} />);
  return handlers;
};

describe('FloorPlanDetails', () => {
  it('opens the floor picked in the list', () => {
    const { onOpenPlan } = setup();
    fireEvent.change(screen.getByDisplayValue('Plant · Ground · Main map'), { target: { value: 'p2' } });
    expect(onOpenPlan).toHaveBeenCalledWith('p2');
  });

  it('reports name edits as partial plans', () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByDisplayValue('Ground'), { target: { value: 'Mezzanine' } });
    fireEvent.change(screen.getByDisplayValue('Main map'), { target: { value: 'Line 2' } });
    expect(onChange).toHaveBeenCalledWith({ floor: 'Mezzanine' });
    expect(onChange).toHaveBeenCalledWith({ name: 'Line 2' });
  });

  it('turns the plan width into a scale and ignores widths that are not positive', () => {
    const { onChange } = setup();
    const width = screen.getByDisplayValue(String(Number((CANVAS_WIDTH * 0.05).toFixed(1))));
    fireEvent.change(width, { target: { value: '0' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(width, { target: { value: '80' } });
    expect(onChange).toHaveBeenCalledWith({ metresPerUnit: 80 / CANVAS_WIDTH });
  });

  it('keeps the last floor from being removed', () => {
    const { onRemovePlan } = setup([plan('p1', 'Ground')]);
    const remove = screen.getByLabelText('Remove this floor plan') as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    fireEvent.click(remove);
    expect(onRemovePlan).not.toHaveBeenCalled();
  });
});
