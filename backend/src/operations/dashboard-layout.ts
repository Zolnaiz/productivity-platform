/**
 * Each person's home page, arranged by them (PLAN_V2 M10 "хувийн самбар"): which widgets show and in what order.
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

export interface WidgetPlace {
  id: WidgetId;
  hidden: boolean;
}

/** The layout of somebody who never arranged it: every widget, in the page's order, shown. */
export const defaultLayout = (): WidgetPlace[] => WIDGETS.map((id) => ({ id, hidden: false }));

/**
 * The layout as stored, from whatever was sent: known widgets only, each once (the first place wins), `hidden` a
 * boolean; widgets the person has not placed - including ones added to the page later - follow in the page's order,
 * shown. So the result always holds every widget exactly once.
 */
export const cleanLayout = (input: unknown): WidgetPlace[] => {
  const rows = Array.isArray(input) ? input : [];
  const placed: WidgetPlace[] = [];
  for (const row of rows) {
    const id = (typeof row === 'string' ? row : (row as { id?: unknown } | null)?.id) as WidgetId;
    if (!WIDGETS.includes(id) || placed.some((place) => place.id === id)) continue;
    placed.push({ id, hidden: typeof row === 'object' && (row as { hidden?: unknown }).hidden === true });
  }
  const rest = WIDGETS.filter((id) => !placed.some((place) => place.id === id)).map((id) => ({ id, hidden: false }));
  return [...placed, ...rest];
};
