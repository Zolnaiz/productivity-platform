/** Unit test for FloorPlanSelectionBars.tsx: the strips above the canvas for measuring, rooms, openings and arranging. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ArrangeBar, CalibrationBar, OpeningBar, RoomBar } from './FloorPlanSelectionBars';

describe('CalibrationBar', () => {
  it('asks for the length only once the line is drawn, and applies it on Enter', () => {
    const onApply = vi.fn();
    const { rerender } = render(<CalibrationBar drawn={false} metres="10" onMetres={vi.fn()} onApply={onApply} />);
    expect(screen.queryByRole('spinbutton')).toBeNull();

    rerender(<CalibrationBar drawn metres="10" onMetres={vi.fn()} onApply={onApply} />);
    fireEvent.keyDown(screen.getByRole('spinbutton'), { key: 'Enter' });
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});

describe('RoomBar', () => {
  it('renames the room and shows its area without letting it be typed', () => {
    const onRename = vi.fn();
    render(<RoomBar name="Store" area="12.5 m²" onRename={onRename} onDone={vi.fn()} />);

    fireEvent.change(screen.getByDisplayValue('Store'), { target: { value: 'Tool store' } });
    expect(onRename).toHaveBeenCalledWith('Tool store');
    expect(screen.getByText('12.5 m²').tagName).toBe('SPAN');
  });
});

describe('OpeningBar', () => {
  const bar = (kind: 'door' | 'window' = 'door') => {
    const props = { onWidth: vi.fn(), onToggleHinge: vi.fn(), onFlip: vi.fn(), onRemove: vi.fn() };
    render(<OpeningBar kind={kind} widthMetres={0.9} {...props} />);
    return props;
  };

  it('passes on a typed width in metres and ignores one that is not a width', () => {
    const props = bar();
    const input = screen.getByDisplayValue('0.9');

    fireEvent.change(input, { target: { value: '1.2' } });
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.change(input, { target: { value: '-1' } });
    expect(props.onWidth.mock.calls).toEqual([[1.2]]);
  });

  it('offers hinge and swing for a door, not for a window', () => {
    const props = bar();
    fireEvent.click(screen.getByRole('button', { name: 'Other hinge' }));
    fireEvent.click(screen.getByRole('button', { name: 'Other side' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect([props.onToggleHinge, props.onFlip, props.onRemove].every((fn) => fn.mock.calls.length === 1)).toBe(true);
  });

  it('has no hinge or swing for a window', () => {
    bar('window');
    expect(screen.queryByRole('button', { name: 'Other hinge' })).toBeNull();
  });
});

describe('ArrangeBar', () => {
  it('aligns from two areas but spaces them out only from three', () => {
    const onArrange = vi.fn();
    const { rerender } = render(<ArrangeBar count={2} onArrange={onArrange} />);

    expect(screen.getByText('2 areas selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Align left' }));
    expect(onArrange).toHaveBeenCalledWith({ align: 'left' });
    expect((screen.getByRole('button', { name: 'Space across' }) as HTMLButtonElement).disabled).toBe(true);

    rerender(<ArrangeBar count={3} onArrange={onArrange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Space across' }));
    expect(onArrange).toHaveBeenLastCalledWith({ distribute: 'horizontal' });
  });
});
