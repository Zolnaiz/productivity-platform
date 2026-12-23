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

/**
 * Every widget the home page knows, in the order a new person sees them: what
 * needs an answer first (a manager's figures and decisions), then one's own
 * work and day, then the card. The last three were the home page before the
 * lists above them took over their work; a person who misses one shows it.
 */
export const WIDGETS = [
  'weekReminder',
  'susReminder',
  'setup',
  'figures',
  'decisions',
  'teamLoad',
  'myDay',
  'dayLog',
  'roleHome',
  'quickActions',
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

/** How a widget starts before the person arranges it; shown at full width unless named here. */
const STARTS: Partial<Record<WidgetId, { size?: WidgetSize; hidden?: boolean }>> = {
  decisions: { size: 2 },
  teamLoad: { size: 1 },
  myDay: { size: 2 },
  dayLog: { size: 1 },
  quickActions: { hidden: true },
  actionCenter: { hidden: true },
  recent: { hidden: true },
};

const startOf = (id: WidgetId): WidgetPlace => ({ id, hidden: STARTS[id]?.hidden ?? false, size: STARTS[id]?.size ?? FULL_WIDTH });

const sizeOf = (value: unknown): WidgetSize => (WIDGET_SIZES.includes(value as WidgetSize) ? (value as WidgetSize) : FULL_WIDTH);

/** The layout of somebody who never arranged it: every widget, in the page's order, as it starts. */
export const defaultLayout = (): WidgetPlace[] => WIDGETS.map(startOf);

/**
 * The layout as stored, from whatever was sent: known widgets only, each once (the first place wins), `hidden` a
 * boolean, `size` 1-3 (else full width); widgets the person has not placed - including ones added to the page later -
 * follow in the page's order, as they start. So the result always holds every widget exactly once.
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
  const rest = WIDGETS.filter((id) => !placed.some((place) => place.id === id)).map(startOf);
  return [...placed, ...rest];
};
