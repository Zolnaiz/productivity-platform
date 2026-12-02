// The home page's widgets as the person arranged them (dashboardLayout.ts).
import { describe, expect, it } from 'vitest';
import { completeLayout, defaultLayout, moveWidget, toggleWidget, visibleWidgets, WIDGETS } from './dashboardLayout';

describe('dashboard layout', () => {
  it('completes a saved layout with every widget once, the rest after it', () => {
    const layout = completeLayout([{ id: 'recent' }, { id: 'nope' }, { id: 'recent', hidden: true }]);
    expect(layout[0]).toEqual({ id: 'recent', hidden: false });
    expect(layout).toHaveLength(WIDGETS.length);
    expect(completeLayout(null)).toEqual(defaultLayout());
  });

  it('draws only shown widgets this person can have, in their order', () => {
    const layout = toggleWidget(completeLayout([{ id: 'actionCenter' }, { id: 'figures' }]), 'quickActions');
    const notManager = (id: string) => id !== 'figures' && id !== 'recent';
    const drawn = visibleWidgets(layout, notManager);
    expect(drawn[0]).toBe('actionCenter');
    expect(drawn).not.toContain('figures');
    expect(drawn).not.toContain('quickActions');
  });

  it('moves a widget past ones the person does not have, and not past either end', () => {
    const layout = completeLayout([{ id: 'myDay' }, { id: 'figures' }, { id: 'actionCenter' }]);
    const moved = moveWidget(layout, 'actionCenter', -1, (id) => id !== 'figures');
    expect(moved.slice(0, 3).map((w) => w.id)).toEqual(['actionCenter', 'figures', 'myDay']);
    expect(moveWidget(layout, 'myDay', -1)).toBe(layout);
    expect(moveWidget(layout, layout[layout.length - 1].id, 1)).toBe(layout);
  });
});
