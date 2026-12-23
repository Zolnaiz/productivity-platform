// Each person's home page layout (dashboard-layout.ts).
import { cleanLayout, defaultLayout, WIDGETS } from './dashboard-layout';

describe('dashboard layout', () => {
  it('somebody who never arranged it gets every widget in the page’s order, each as it starts', () => {
    expect(defaultLayout().map((w) => w.id)).toEqual([...WIDGETS]);
    expect(cleanLayout(null)).toEqual(defaultLayout());
    // The work list beside the day log; what they replaced waits hidden.
    const start = Object.fromEntries(defaultLayout().map((w) => [w.id, w]));
    expect([start.myDay.size, start.dayLog.size, start.figures.size]).toEqual([2, 1, 3]);
    expect(defaultLayout().filter((w) => w.hidden).map((w) => w.id)).toEqual(['quickActions', 'actionCenter', 'recent']);
  });

  it('keeps the chosen order and what is hidden, and puts the rest after it', () => {
    const layout = cleanLayout([{ id: 'actionCenter' }, { id: 'quickActions', hidden: true }]);
    expect(layout.slice(0, 2)).toEqual([
      { id: 'actionCenter', hidden: false, size: 3 },
      { id: 'quickActions', hidden: true, size: 3 },
    ]);
    expect(layout.map((w) => w.id).sort()).toEqual([...WIDGETS].sort());
    expect(layout.slice(2)).toEqual(defaultLayout().filter((w) => !['actionCenter', 'quickActions'].includes(w.id)));
  });

  it('drops unknown widgets and repeats, and anything that is not a true hidden', () => {
    const layout = cleanLayout([{ id: 'salary' }, { id: 'myDay', hidden: 'yes' }, { id: 'myDay', hidden: true }, 'recent', 7, null]);
    expect(layout[0]).toEqual({ id: 'myDay', hidden: false, size: 3 });
    expect(layout[1]).toEqual({ id: 'recent', hidden: false, size: 3 });
    expect(layout).toHaveLength(WIDGETS.length);
  });

  it('keeps a width of one, two or three columns, and makes anything else full width', () => {
    const layout = cleanLayout([{ id: 'myDay', size: 1 }, { id: 'recent', size: 2 }, { id: 'figures', size: 4 }, { id: 'setup', size: '1' }]);
    expect(layout.slice(0, 4).map((w) => w.size)).toEqual([1, 2, 3, 3]);
  });
});
