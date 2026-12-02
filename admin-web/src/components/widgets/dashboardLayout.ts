/**
 * The home page's widgets as the person arranged them (PLAN_V2 M10). The server keeps the layout and cleans what is
 * sent (backend operations/dashboard-layout.ts, the same widget list); these pure helpers lay it out for this page
 * and change it while the person arranges it. dashboardLayout.test.ts states the rules.
 */

/** Every widget on the home page, in the order a new person sees them. Kept equal to the server's WIDGETS. */
export const WIDGETS = [
  'quickActions',
  'weekReminder',
  'susReminder',
  'setup',
  'myDay',
  'roleHome',
  'figures',
  'actionCenter',
  'recent',
] as const;

export type WidgetId = (typeof WIDGETS)[number];

export interface WidgetPlace {
  id: WidgetId;
  hidden: boolean;
}

export const defaultLayout = (): WidgetPlace[] => WIDGETS.map((id) => ({ id, hidden: false }));

/** Every known widget once: the saved places first, the rest after in the page's order (as the server does). */
export const completeLayout = (saved: Array<{ id: string; hidden?: boolean }> | null | undefined): WidgetPlace[] => {
  const placed: WidgetPlace[] = [];
  for (const row of saved ?? []) {
    const id = row?.id as WidgetId;
    if (WIDGETS.includes(id) && !placed.some((place) => place.id === id)) placed.push({ id, hidden: row.hidden === true });
  }
  return [...placed, ...WIDGETS.filter((id) => !placed.some((place) => place.id === id)).map((id) => ({ id, hidden: false }))];
};

/**
 * The widgets to draw, in order: shown ones this person can have. Which they can have depends on the role (the
 * organisation's figures are for managers), and is the page's call; the layout only orders and hides.
 */
export const visibleWidgets = (layout: WidgetPlace[], available: (id: WidgetId) => boolean): WidgetId[] =>
  layout.filter((place) => !place.hidden && available(place.id)).map((place) => place.id);

/**
 * Moves a widget one place up (-1) or down (+1) among those this person can have, so a press always visibly moves
 * it - never past a widget the person does not see. At either end nothing changes.
 */
export const moveWidget = (
  layout: WidgetPlace[],
  id: WidgetId,
  step: -1 | 1,
  available: (id: WidgetId) => boolean = () => true,
): WidgetPlace[] => {
  const from = layout.findIndex((place) => place.id === id);
  if (from < 0) return layout;
  let to = from + step;
  while (to >= 0 && to < layout.length && !available(layout[to].id)) to += step;
  if (to < 0 || to >= layout.length) return layout;
  const next = [...layout];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
};

/** Shows a hidden widget or hides a shown one. */
export const toggleWidget = (layout: WidgetPlace[], id: WidgetId): WidgetPlace[] =>
  layout.map((place) => (place.id === id ? { ...place, hidden: !place.hidden } : place));
