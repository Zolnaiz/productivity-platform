// The home page's widgets as the person arranged them (dashboardLayout.ts).
import { describe, expect, it } from 'vitest';
import { completeLayout, defaultLayout, moveWidget, resizeWidget, toggleWidget, visibleWidgets, widthOf, WIDGETS } from './dashboardLayout';

describe('dashboard layout', () => {
  it('completes a saved layout with every widget once, the rest after it', () => {
    const layout = completeLayout([{ id: 'recent' }, { id: 'nope' }, { id: 'recent', hidden: true }]);
    expect(layout[0]).toEqual({ id: 'recent', hidden: false, size: 3 });
    expect(layout).toHaveLength(WIDGETS.length);
    expect(completeLayout(null)).toEqual(defaultLayout());
  });

  it('starts with the lists beside each other and the widgets they replaced hidden', () => {
    const start = defaultLayout();
    expect([widthOf(start, 'decisions'), widthOf(start, 'teamLoad'), widthOf(start, 'myDay'), widthOf(start, 'dayLog')]).toEqual([2, 1, 2, 1]);
    expect(start.filter((place) => place.hidden).map((place) => place.id)).toEqual(['quickActions', 'actionCenter', 'recent']);
    // A person who arranged the page before a widget existed gets it as it starts.
    expect(completeLayout([{ id: 'myDay' }]).find((place) => place.id === 'dayLog')).toEqual({ id: 'dayLog', hidden: false, size: 1 });
  });

  it('draws only shown widgets this person can have, in their order', () => {
    const layout = toggleWidget(completeLayout([{ id: 'actionCenter' }, { id: 'figures' }]), 'roleHome');
    const notManager = (id: string) => id !== 'figures' && id !== 'recent';
    const drawn = visibleWidgets(layout, notManager);
    expect(drawn[0]).toBe('actionCenter');
    expect(drawn).not.toContain('figures');
    expect(drawn).not.toContain('roleHome');
  });

  it('keeps a width of one to three columns, reads anything else as full width, and changes one widget only', () => {
    const layout = completeLayout([{ id: 'myDay', size: 1 }, { id: 'recent', size: 7 }]);
    expect(widthOf(layout, 'myDay')).toBe(1);
    expect(widthOf(layout, 'recent')).toBe(3);
    const narrowed = resizeWidget(layout, 'recent', 2);
    expect(widthOf(narrowed, 'recent')).toBe(2);
    expect(widthOf(narrowed, 'myDay')).toBe(1);
    // A layout saved before widths existed.
    expect(widthOf([{ id: 'figures', hidden: false }], 'figures')).toBe(3);
  });

  it('moves a widget past ones the person does not have, and not past either end', () => {
    const layout = completeLayout([{ id: 'myDay' }, { id: 'figures' }, { id: 'actionCenter' }]);
    const moved = moveWidget(layout, 'actionCenter', -1, (id) => id !== 'figures');
    expect(moved.slice(0, 3).map((w) => w.id)).toEqual(['actionCenter', 'figures', 'myDay']);
    expect(moveWidget(layout, 'myDay', -1)).toBe(layout);
    expect(moveWidget(layout, layout[layout.length - 1].id, 1)).toBe(layout);
  });
});
