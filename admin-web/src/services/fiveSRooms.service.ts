/**
 * API client for 5S read per room (STATUS P3-26): GET /five-s-rooms, worked out by the server from the room each
 * zone was saved with (backend operations/five-s-rooms.ts; the editor writes it, floorPlanRoomSummary.ts withRooms).
 * The demo workspace has no server and returns no rooms, so the card that reads this stays hidden there.
 */
import { get, isDemoMode } from './api';

export interface RoomRow {
  layoutId: string;
  site: string;
  floor: string;
  key: string;
  name: string;
  areaSquareMetres: number;
  zones: number;
  averageScore: number | null;
  floorWeightedScore: number | null;
  /** 0 to 1. */
  auditedShare: number;
  openRedTags: number;
  tagsPerHundred: number | null;
}

export interface RoomsOverview {
  rooms: RoomRow[];
  unplaced: number;
}

export const fiveSRoomsService = {
  overview: async (): Promise<RoomsOverview> => {
    if (isDemoMode()) return { rooms: [], unplaced: 0 };
    return get<RoomsOverview>('/five-s-rooms');
  },
};
