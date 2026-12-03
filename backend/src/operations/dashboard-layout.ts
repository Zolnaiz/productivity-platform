/**
 * Each person's home page, arranged by them (PLAN_V2 M10 "хувийн самбар"): which widgets show, in what order, and
 * how wide - one, two or all three columns of a wide screen (a phone always stacks them).
 * The page offers a fixed set of widgets; a person may hide any and move any. What a widget shows is still decided
 * by the server and the person's role (a widget for managers stays empty for somebody else), so this only orders and
 * hides - it never grants anything.
 *
 * Pure functions; DashboardLayoutService keeps the result in person_profiles.dashboard_layout, the web page
 * (admin-web components/widgets/dashboardLayout.ts) lays it out, and dashboard-layout.spec.ts states the rules.
 */

/** Every widget the home page knows, in the order a new person sees them. */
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

/** How many of the three columns a widget spans; a widget is full width unless the person narrows it. */
export const WIDGET_SIZES = [1, 2, 3] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];
export const FULL_WIDTH: WidgetSize = 3;

export interface WidgetPlace {
  id: WidgetId;
  hidden: boolean;
  size: WidgetSize;
}

const sizeOf = (value: unknown): WidgetSize => (WIDGET_SIZES.includes(value as WidgetSize) ? (value as WidgetSize) : FULL_WIDTH);

/** The layout of somebody who never arranged it: every widget, in the page's order, shown, full width. */
export const defaultLayout = (): WidgetPlace[] => WIDGETS.map((id) => ({ id, hidden: false, size: FULL_WIDTH }));

/**
 * The layout as stored, from whatever was sent: known widgets only, each once (the first place wins), `hidden` a
 * boolean, `size` 1-3 (else full width); widgets the person has not placed - including ones added to the page later - follow in the page's order,
 * shown. So the result always holds every widget exactly once.
 */
export const cleanLayout = (input: unknown): WidgetPlace[] => {
  const rows = Array.isArray(input) ? input : [];
  const placed: WidgetPlace[] = [];
  for (const row of rows) {
    const id = (typeof row === 'string' ? row : (row as { id?: unknown } | null)?.id) as WidgetId;
    if (!WIDGETS.includes(id) || placed.some((place) => place.id === id)) continue;
    const fields = typeof row === 'object' ? (row as { hidden?: unknown; size?: unknown }) : {};
    placed.push({ id, hidden: fields.hidden === true, size: sizeOf(fields.size) });
  }
  const rest = WIDGETS.filter((id) => !placed.some((place) => place.id === id)).map((id) => ({ id, hidden: false, size: FULL_WIDTH }));
  return [...placed, ...rest];
};
