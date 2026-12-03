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

/** How many of three columns a widget spans on a wide screen (the server's WIDGET_SIZES); full width by default. */
export const WIDGET_SIZES = [1, 2, 3] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];
export const FULL_WIDTH: WidgetSize = 3;

export interface WidgetPlace {
  id: WidgetId;
  hidden: boolean;
  /** Missing in a layout saved before widths existed: read as full width. */
  size?: WidgetSize;
}

const sizeOf = (value: unknown): WidgetSize => (WIDGET_SIZES.includes(value as WidgetSize) ? (value as WidgetSize) : FULL_WIDTH);

export const defaultLayout = (): WidgetPlace[] => WIDGETS.map((id) => ({ id, hidden: false, size: FULL_WIDTH }));

/** Every known widget once: the saved places first, the rest after in the page's order (as the server does). */
export const completeLayout = (saved: Array<{ id: string; hidden?: boolean; size?: number }> | null | undefined): WidgetPlace[] => {
  const placed: WidgetPlace[] = [];
  for (const row of saved ?? []) {
    const id = row?.id as WidgetId;
    if (WIDGETS.includes(id) && !placed.some((place) => place.id === id)) placed.push({ id, hidden: row.hidden === true, size: sizeOf(row.size) });
  }
  const rest = WIDGETS.filter((id) => !placed.some((place) => place.id === id)).map((id) => ({ id, hidden: false, size: FULL_WIDTH }));
  return [...placed, ...rest];
};

/** The grid classes for a width: stacked on a phone, its share of three columns from a large screen up. */
export const SPAN_CLASS: Record<WidgetSize, string> = { 1: 'lg:col-span-1', 2: 'lg:col-span-2', 3: 'lg:col-span-3' };

/** The width a widget is drawn at. */
export const widthOf = (layout: WidgetPlace[], id: WidgetId): WidgetSize => sizeOf(layout.find((place) => place.id === id)?.size);

/** Sets how many columns one widget spans. */
export const resizeWidget = (layout: WidgetPlace[], id: WidgetId, size: WidgetSize): WidgetPlace[] =>
  layout.map((place) => (place.id === id ? { ...place, size } : place));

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
