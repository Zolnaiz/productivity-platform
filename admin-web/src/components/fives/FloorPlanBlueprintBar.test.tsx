/**
 * The blueprint bar passes its edits back to the editor, and its score legend
 * only appears, translated, while the areas are coloured by audit score.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FloorPlanBlueprintBar, { FloorPlanColorMode } from './FloorPlanBlueprintBar';
import { AUDIT_PASSING_SCORE, AUDIT_URGENT_SCORE } from '../charts/palette';

const setup = (colorMode: FloorPlanColorMode, hasBlueprint = true) => {
  const handlers = {
    onPickBlueprint: vi.fn(),
    onClearBlueprint: vi.fn(),
    onOpacityChange: vi.fn(),
    onColorModeChange: vi.fn(),
  };
  render(<FloorPlanBlueprintBar hasBlueprint={hasBlueprint} opacity={undefined} colorMode={colorMode} {...handlers} />);
  return handlers;
};

describe('FloorPlanBlueprintBar', () => {
  it('hides the legend while areas keep their own colours', () => {
    setup('plan');
    expect(screen.queryByRole('group', { name: 'Color legend' })).toBeNull();
  });

  it('shows the translated score bands when colouring by score', () => {
    setup('condition');
    const legend = screen.getByRole('group', { name: 'Color legend' });
    expect(legend.textContent).toContain(`Passing (${AUDIT_PASSING_SCORE}%+)`);
    expect(legend.textContent).toContain(`Below pass (${AUDIT_URGENT_SCORE}–${AUDIT_PASSING_SCORE - 1}%)`);
    expect(legend.textContent).toContain(`Needs attention (under ${AUDIT_URGENT_SCORE}%)`);
    expect(legend.textContent).toContain('Not audited yet');
  });

  it('reports the colour switch, the opacity and the blueprint buttons', () => {
    const handlers = setup('plan');
    fireEvent.click(screen.getByLabelText('Colour by audit score'));
    expect(handlers.onColorModeChange).toHaveBeenCalledWith('condition');

    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.8' } });
    expect(handlers.onOpacityChange).toHaveBeenCalledWith(0.8);

    fireEvent.click(screen.getByText('Blueprint'));
    expect(handlers.onPickBlueprint).toHaveBeenCalled();
  });

  it('cannot clear a blueprint that is not there', () => {
    setup('plan', false);
    const clear = screen.getByText('Clear').closest('button') as HTMLButtonElement;
    expect(clear.disabled).toBe(true);
  });
});
