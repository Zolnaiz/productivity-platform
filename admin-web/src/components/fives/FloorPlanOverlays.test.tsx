/** Unit test for FloorPlanOverlays.tsx: the scale bar, the selection outline, calibration, marquee and resize handles. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FloorPlanOverlays, FloorPlanOverlaysProps, FloorPlanResizeHandles } from './FloorPlanOverlays';
import { canvasColours } from './floorPlanTheme';

const colours = canvasColours(false);

/** The overlays inside an <svg>, as the editor draws them; one plan unit is 0.1 m, the view 400 units (40 m) wide. */
const drawOverlays = (over: Partial<FloorPlanOverlaysProps> = {}) =>
  render(
    <svg>
      <FloorPlanOverlays
        view={{ x: 0, y: 0, width: 400, height: 300 }}
        colours={colours}
        metresPerUnit={0.1}
        selectionOutline={null}
        selectedCount={0}
        calibration={null}
        marquee={null}
        {...over}
      />
    </svg>,
  );

describe('FloorPlanOverlays', () => {
  it('draws a scale bar of a round length that never takes the pointer', () => {
    drawOverlays();

    const bar = screen.getByTestId('five-s-scale-bar');
    expect(bar.getAttribute('pointer-events')).toBe('none');
    // A quarter of 40 m is 10 m, already round: 100 plan units long.
    expect(bar.textContent).toBe('10.0 m');
    const line = bar.querySelector('line')!;
    expect(Number(line.getAttribute('x2')) - Number(line.getAttribute('x1'))).toBeCloseTo(100);
  });

  it('outlines a selection only when more than one area is in it', () => {
    const outline = { x: 10, y: 20, width: 50, height: 40 };
    const { container, rerender } = drawOverlays({ selectionOutline: outline, selectedCount: 1 });
    expect(container.querySelector('rect[stroke-dasharray]')).toBeNull();

    rerender(
      <svg>
        <FloorPlanOverlays
          view={{ x: 0, y: 0, width: 400, height: 300 }}
          colours={colours}
          metresPerUnit={0.1}
          selectionOutline={outline}
          selectedCount={2}
          calibration={null}
          marquee={null}
        />
      </svg>,
    );
    const drawn = container.querySelector('rect[stroke-dasharray]')!;
    // Four units of air around the areas, so the outline does not sit on their edges.
    expect([drawn.getAttribute('x'), drawn.getAttribute('width')]).toEqual(['6', '58']);
  });

  it('draws the line being measured and the rubber band of a drag', () => {
    const { container } = drawOverlays({
      calibration: { from: { x: 0, y: 0 }, to: { x: 30, y: 40 } },
      marquee: { x: 5, y: 5, width: 20, height: 10 },
    });

    expect(container.querySelectorAll('circle')).toHaveLength(2);
    expect(container.querySelector('line[x2="30"]')).not.toBeNull();
    expect(container.querySelector('rect[width="20"][height="10"]')?.getAttribute('pointer-events')).toBe('none');
  });
});

describe('FloorPlanResizeHandles', () => {
  it('draws nothing without a selected box', () => {
    const { container } = render(<svg><FloorPlanResizeHandles box={null} colours={colours} onGrab={vi.fn()} /></svg>);
    expect(container.querySelectorAll('rect')).toHaveLength(0);
  });

  it('puts a handle on each corner and says which one was grabbed', () => {
    const onGrab = vi.fn();
    render(
      <svg>
        <FloorPlanResizeHandles box={{ x: 100, y: 50, width: 40, height: 20 }} colours={colours} onGrab={onGrab} />
      </svg>,
    );

    const se = screen.getByTestId('five-s-resize-se');
    // Centred on the corner: 12 units square, so 6 back from it.
    expect([se.getAttribute('x'), se.getAttribute('y')]).toEqual(['134', '64']);
    expect(screen.getByTestId('five-s-resize-nw').getAttribute('x')).toBe('94');

    fireEvent.pointerDown(se);
    expect(onGrab).toHaveBeenCalledWith(expect.anything(), 'se');
  });
});
