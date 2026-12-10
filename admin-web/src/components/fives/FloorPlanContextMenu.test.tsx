/** Unit test for FloorPlanContextMenu.tsx: what the canvas's right-click menu offers, and reaching it by keyboard. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FloorPlanContextMenu, { FloorPlanContextMenuProps } from './FloorPlanContextMenu';

const menu = (over: Partial<FloorPlanContextMenuProps> = {}) => {
  const props: FloorPlanContextMenuProps = {
    position: { x: 40, y: 60 },
    hasZone: true,
    canZoomTo: true,
    hasObject: false,
    canPaste: false,
    canReorder: () => true,
    actions: { duplicate: vi.fn(), copy: vi.fn(), paste: vi.fn(), zoomTo: vi.fn(), reorder: vi.fn(), remove: vi.fn() },
    onRun: vi.fn((action: () => void) => action()),
    onClose: vi.fn(),
    ...over,
  };
  const view = render(<FloorPlanContextMenu {...props} />);
  return { props, view };
};

const item = (name: RegExp) => screen.getByRole('menuitem', { name }) as HTMLButtonElement;

describe('FloorPlanContextMenu', () => {
  it('offers what the selection allows: an area, but nothing to restack or paste', () => {
    menu();

    expect(item(/Duplicate/).disabled).toBe(false);
    expect(item(/Delete/).disabled).toBe(false);
    expect(item(/Paste/).disabled).toBe(true);
    expect(item(/Bring forward/).disabled).toBe(true);
  });

  it('acts on several selected areas at once, but zooms only to one', () => {
    menu({ canZoomTo: false });

    expect(item(/Duplicate/).disabled).toBe(false);
    expect(item(/Copy/).disabled).toBe(false);
    expect(item(/Delete/).disabled).toBe(false);
    expect(item(/Zoom/).disabled).toBe(true);
  });

  it('restacks an object only the ways it can still move', () => {
    const { props } = menu({ hasZone: false, canZoomTo: false, hasObject: true, canReorder: (move) => move !== 'front' });

    expect(item(/Bring to front/).disabled).toBe(true);
    fireEvent.click(item(/Send to back/));
    expect(props.actions.reorder).toHaveBeenCalledWith('back');
    expect(props.onRun).toHaveBeenCalledTimes(1);
  });

  it('opens at the pointer and closes on a click outside', () => {
    const { props, view } = menu();

    expect(screen.getByRole('menu').style.left).toBe('40px');
    fireEvent.click(view.container.querySelector('[aria-hidden="true"]')!);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('takes the focus to its first usable item and moves it with the arrow keys, skipping the disabled', () => {
    menu();

    expect(document.activeElement).toBe(item(/Duplicate/));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(item(/Copy/));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    // Paste is disabled, so the next stop is Zoom to.
    expect(document.activeElement).toBe(item(/Zoom/));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    // Round from the top to the last usable item.
    expect(document.activeElement).toBe(item(/Delete/));
  });
});
