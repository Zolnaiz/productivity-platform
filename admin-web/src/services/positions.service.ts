/**
 * API client for positions as records (PLAN_V2 M1): /positions (backend operations/positions.controller.ts). The
 * structure is a tree by reports-to with each position's unit, grade, seats and holders; extra positions are what a
 * person holds besides their main one. The demo workspace has no structure, so it lists none and saves nothing.
 */
import { get, isDemoMode, post, put } from './api';

export interface Seats {
  headcount: number | null;
  filled: number;
  /** Seats not taken; null when no headcount is set. */
  open: number | null;
  over: boolean;
}

export interface PositionNode {
  position: string;
  positionKey: string;
  reportsTo: string | null;
  departmentId: string | null;
  departmentName: string | null;
  jobFamily: string | null;
  gradeBand: string | null;
  seats: Seats;
  holders: Array<{ id: string; name: string }>;
  extraHolders: Array<{ id: string; userId: string; name: string; startedAt: string }>;
  children: PositionNode[];
}

export interface PositionExtra {
  id: string;
  userId: string;
  position: string;
  startedAt: string;
  endedAt: string | null;
}

/** What may change about where a position sits; a field left out stays as it is, null clears it. */
export interface PlaceChange {
  position: string;
  departmentId?: string | null;
  headcount?: number | null;
  reportsTo?: string | null;
}

export const positionsService = {
  structure: (): Promise<PositionNode[]> => (isDemoMode() ? Promise.resolve([]) : get<PositionNode[]>('/positions/structure')),

  setPlace: (change: PlaceChange): Promise<PositionNode[]> => put<PositionNode[]>('/positions/place', change),

  extras: (userId?: string): Promise<PositionExtra[]> =>
    isDemoMode() ? Promise.resolve([]) : get<PositionExtra[]>(userId ? `/positions/extras?userId=${encodeURIComponent(userId)}` : '/positions/extras'),

  addExtra: (userId: string, position: string): Promise<PositionExtra> => post<PositionExtra>('/positions/extras', { userId, position }),

  endExtra: (id: string): Promise<PositionExtra> => post<PositionExtra>(`/positions/extras/${id}/end`),
};

/** Every position of a tree, depth first, with its depth: for lists and for choosing a parent. */
export const flattenPositions = (nodes: PositionNode[], depth = 0): Array<{ node: PositionNode; depth: number }> =>
  nodes.flatMap((node) => [{ node, depth }, ...flattenPositions(node.children, depth + 1)]);
