// Each person's home page layout (dashboard-layout.ts).
import { cleanLayout, defaultLayout, WIDGETS } from './dashboard-layout';

describe('dashboard layout', () => {
  it('somebody who never arranged it sees every widget in the page’s order', () => {
    expect(defaultLayout().map((w) => w.id)).toEqual([...WIDGETS]);
    expect(defaultLayout().every((w) => !w.hidden)).toBe(true);
    expect(cleanLayout(null)).toEqual(defaultLayout());
  });

  it('keeps the chosen order and what is hidden, and puts the rest after it', () => {
    const layout = cleanLayout([{ id: 'actionCenter' }, { id: 'quickActions', hidden: true }]);
    expect(layout.slice(0, 2)).toEqual([
      { id: 'actionCenter', hidden: false, size: 3 },
      { id: 'quickActions', hidden: true, size: 3 },
    ]);
    expect(layout.map((w) => w.id).sort()).toEqual([...WIDGETS].sort());
    expect(layout.slice(2).every((w) => !w.hidden)).toBe(true);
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
    expect(defaultLayout().every((w) => w.size === 3)).toBe(true);
  });
});
