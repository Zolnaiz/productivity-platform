/**
 * API client for my home page layout (PLAN_V2 M10): GET and PUT /dashboard/layout (backend
 * operations/dashboard-layout.controller.ts), always the signed-in person's own. The demo workspace has no server,
 * so there it is kept in this browser only.
 */
import { completeLayout, WidgetPlace } from '../components/widgets/dashboardLayout';
import { get, isDemoMode, put } from './api';

const DEMO_KEY = 'productivity-demo-dashboard-layout';

const readDemo = (): WidgetPlace[] => {
  try {
    return completeLayout(JSON.parse(localStorage.getItem(DEMO_KEY) || '[]'));
  } catch {
    return completeLayout(null);
  }
};

export const dashboardLayoutService = {
  mine: async (): Promise<WidgetPlace[]> =>
    isDemoMode() ? readDemo() : completeLayout(await get<WidgetPlace[]>('/dashboard/layout')),

  save: async (widgets: WidgetPlace[]): Promise<WidgetPlace[]> => {
    if (!isDemoMode()) return completeLayout(await put<WidgetPlace[]>('/dashboard/layout', { widgets }));
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(widgets));
    } catch {
      // A browser that keeps nothing still shows the layout until the page is left.
    }
    return completeLayout(widgets);
  },
};
