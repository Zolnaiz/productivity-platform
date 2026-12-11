/**
 * The structure of a 5S floor plan as SVG layers (STATUS P2-14, split out of FiveSFloorPlanSetup's canvas): rooms
 * with their names and areas, walls cut by their openings, routes, doors and windows, the corner handles, and the
 * wall or route being drawn with its length. Drawn first, under the zones and objects, because a room is the floor
 * everything else stands on.
 *
 * Presentational: the editor owns the plan, the tool in hand and the selection, and gets back what the person
 * grabbed (a room to name, an opening or a corner to drag) through the three callbacks.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FiveSLayoutPlan, PlanPoint } from '../../types/fiveS.types';
import { capturePointer } from './floorPlanGeometry';
import { doorSwing, openingGeometry, wallSegments } from './floorPlanOpenings';
import { routeColours } from './floorPlanPresets';
import { labelIn } from './floorPlanRooms';
import { routeLabelAnchor, routeLength, routePoints } from './floorPlanRoutes';
import { areaInMetres, formatArea, formatLength, toMetres } from './floorPlanScale';
import { CanvasColours } from './floorPlanTheme';
import { Viewport } from './floorPlanViewport';
import { Point, Room, endsOf, roomCentre, roomKey, roomPath, wallLength, wallsOn } from './floorPlanWalls';

export interface FloorPlanStructureLayersProps {
  plan: FiveSLayoutPlan;
  /** The rooms the walls close in (floorPlanWalls detectRooms). */
  rooms: Room[];
  /** The part of the plan on screen; text and strokes scale with it. */
  view: Viewport;
  tool: 'select' | 'wall' | 'door' | 'window' | 'route';
  colours: CanvasColours;
  metresPerUnit: number;
  selectedRoomKey: string;
  selectedOpeningId: string;
  /** The corner being dragged and the one it would join, if any. */
  cornerDrag: { id: string; over: string } | null;
  /** The route being drawn, point by point. */
  drawingRoute: PlanPoint[];
  /** The wall being drawn, from where the drag began to the pointer. */
  drawingWall: { from: Point; to: Point } | null;
  /** A room's floor was clicked with the select tool. */
  onSelectRoom: (key: string) => void;
  /** A door or window was grabbed with the select tool (the pointer is already captured). */
  onGrabOpening: (id: string) => void;
  /** A corner was grabbed with the select tool (the pointer is already captured). */
  onGrabCorner: (id: string) => void;
}

const FloorPlanStructureLayers: React.FC<FloorPlanStructureLayersProps> = ({
  plan,
  rooms,
  view,
  tool,
  colours,
  metresPerUnit,
  selectedRoomKey,
  selectedOpeningId,
  cornerDrag,
  drawingRoute,
  drawingWall,
  onSelectRoom,
  onGrabOpening,
  onGrabCorner,
}) => {
  const { t } = useTranslation();

  return (
    <>
      {/*
        Rooms first, then walls, then everything else: a room is the
        floor and has to sit under what stands on it.
      */}
      {rooms.map((room) => {
        const key = roomKey(room);
        const selected = key === selectedRoomKey;
        const label = labelIn(room, plan.roomLabels ?? []);
        const centre = roomCentre(room);

        return (
          <g key={key}>
            {/*
              The floor is clickable, which is how a room gets named:
              there is nowhere else to click that means "this room".
              It stays behind everything, so a zone or a desk standing
              on it is still what a click on them means.
            */}
            <path
              d={roomPath(room)}
              fill={selected ? `${colours.roomSelected}20` : colours.roomFill}
              stroke={selected ? colours.roomSelected : 'none'}
              strokeWidth={selected ? 1.5 : 0}
              className={tool === 'select' ? 'cursor-pointer' : 'cursor-crosshair'}
              data-testid={`five-s-room-${key}`}
              aria-label={label?.name || t('fiveS.roomUnnamed')}
              onPointerDown={(event) => {
                if (tool !== 'select') return;

                event.stopPropagation();
                onSelectRoom(key);
              }}
            />
            <text
              x={label?.x ?? centre.x}
              y={label?.y ?? centre.y}
              textAnchor="middle"
              className="fill-gray-600 font-medium dark:fill-gray-200"
              style={{ fontSize: view.width * 0.02 }}
              pointerEvents="none"
            >
              {label?.name ?? ''}
            </text>
            <text
              x={label?.x ?? centre.x}
              y={(label?.y ?? centre.y) + view.height * (label ? 0.034 : 0)}
              textAnchor="middle"
              className="fill-gray-500 tabular-nums dark:fill-gray-400"
              style={{ fontSize: view.width * 0.018 }}
              pointerEvents="none"
            >
              {formatArea(areaInMetres(room.area, metresPerUnit))}
            </text>
          </g>
        );
      })}

      {(plan.walls ?? []).map((wall) => {
        const ends = endsOf(wall, plan.corners ?? []);
        if (!ends) return null;

        return (
          <g key={wall.id}>
            {/*
              The pieces left standing either side of the openings, not
              one line with a door drawn over it: a door that does not
              remove wall is a picture of a door.
            */}
            {wallSegments(wall, plan.corners ?? [], plan.openings ?? []).map((segment, index) => (
              <line
                key={`${wall.id}-${index}`}
                x1={segment.from.x}
                y1={segment.from.y}
                x2={segment.to.x}
                y2={segment.to.y}
                stroke={colours.ink}
                strokeWidth={wall.thickness}
                strokeLinecap="butt"
              />
            ))}
            {/*
              Only while the wall tool is in hand. Every wall labelled
              all the time buries the plan under its own measurements.
            */}
            {(tool === 'wall' || (plan.showDimensions ?? false)) && (
              <text
                x={(ends.from.x + ends.to.x) / 2}
                y={(ends.from.y + ends.to.y) / 2 - view.height * 0.016}
                textAnchor="middle"
                className="fill-gray-600 tabular-nums dark:fill-gray-300"
                style={{ fontSize: view.width * 0.016 }}
                pointerEvents="none"
              >
                {formatLength(toMetres(wallLength(wall, plan.corners ?? []), metresPerUnit))}
              </text>
            )}
          </g>
        );
      })}

      {/*
        The paths people and parts take. Drawn over the walls because
        a route that disappears behind a partition is a route nobody
        can follow, and dashed so it reads as a movement rather than
        as something built.
      */}
      {(plan.routes ?? []).map((route) => {
        const anchor = routeLabelAnchor(route.points ?? []);

        return (
          <g key={route.id} pointerEvents="none">
            <polyline
              points={routePoints(route.points ?? [])}
              fill="none"
              stroke={route.colour}
              strokeWidth={Math.max(2, view.width * 0.004)}
              strokeDasharray={`${view.width * 0.012} ${view.width * 0.008}`}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.9}
            />
            {(route.points ?? []).map((point, index) => (
              <circle
                key={`${route.id}-${index}`}
                cx={point.x}
                cy={point.y}
                r={Math.max(2, view.width * 0.004)}
                fill={route.colour}
              />
            ))}
            {anchor && (
              <text
                x={anchor.x}
                y={anchor.y - view.height * 0.012}
                textAnchor="middle"
                className="tabular-nums"
                fill={route.colour}
                style={{ fontSize: view.width * 0.016 }}
              >
                {`${route.name} · ${formatLength(routeLength(route, metresPerUnit))}`}
              </text>
            )}
          </g>
        );
      })}

      {/*
        The one being drawn, so somebody can see what they have walked
        so far and how long it is before they commit to it.
      */}
      {drawingRoute.length > 0 && (
        <g pointerEvents="none">
          <polyline
            points={routePoints(drawingRoute)}
            fill="none"
            stroke={routeColours[(plan.routes ?? []).length % routeColours.length]}
            strokeWidth={Math.max(2, view.width * 0.004)}
            strokeDasharray={`${view.width * 0.012} ${view.width * 0.008}`}
          />
          {drawingRoute.map((point, index) => (
            <circle
              key={`drawing-${index}`}
              cx={point.x}
              cy={point.y}
              r={Math.max(2, view.width * 0.004)}
              fill={routeColours[(plan.routes ?? []).length % routeColours.length]}
            />
          ))}
          {drawingRoute.length > 1 && (
            <text
              x={drawingRoute[drawingRoute.length - 1].x}
              y={drawingRoute[drawingRoute.length - 1].y - view.height * 0.016}
              textAnchor="middle"
              className="tabular-nums"
              fill={routeColours[(plan.routes ?? []).length % routeColours.length]}
              style={{ fontSize: view.width * 0.016 }}
            >
              {formatLength(routeLength({ points: drawingRoute }, metresPerUnit))}
            </text>
          )}
        </g>
      )}

      {/*
        Doors and windows, in the gaps their walls were cut for them.
        A door carries the quarter circle its leaf sweeps, which is the
        one drawing convention here that is a fact about the floor: the
        square metre it covers is not floor anything can stand on.
      */}
      {(plan.openings ?? []).map((opening) => {
        const wall = (plan.walls ?? []).find((candidate) => candidate.id === opening.wallId);
        const geometry = wall ? openingGeometry(opening, wall, plan.corners ?? []) : null;
        if (!wall || !geometry) return null;

        const selected = opening.id === selectedOpeningId;
        const jamb = wall.thickness;
        const swing = opening.kind === 'window' ? null : doorSwing(opening, geometry);

        return (
          <g key={opening.id}>
            {/* The reveal: the wall's depth shown at each jamb. */}
            <line
              x1={geometry.start.x}
              y1={geometry.start.y}
              x2={geometry.end.x}
              y2={geometry.end.y}
              stroke={selected ? '#2563eb' : '#94a3b8'}
              strokeWidth={opening.kind === 'window' ? jamb * 0.45 : 1.2}
              pointerEvents="none"
            />
            {opening.kind === 'window' && (
              <line
                x1={geometry.start.x}
                y1={geometry.start.y}
                x2={geometry.end.x}
                y2={geometry.end.y}
                stroke={colours.paper}
                strokeWidth={jamb * 0.15}
                pointerEvents="none"
              />
            )}
            {swing && (
              <>
                <line
                  x1={swing.hinge.x}
                  y1={swing.hinge.y}
                  x2={swing.tip.x}
                  y2={swing.tip.y}
                  stroke={selected ? '#2563eb' : '#1f2937'}
                  strokeWidth={2}
                  pointerEvents="none"
                />
                <path
                  d={swing.path}
                  fill="none"
                  stroke={selected ? '#2563eb' : '#94a3b8'}
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  pointerEvents="none"
                />
              </>
            )}
            {/*
              A hit target as wide as the wall is thick. Aiming at a
              one-pixel line is not a thing anybody should have to do.
            */}
            <line
              x1={geometry.start.x}
              y1={geometry.start.y}
              x2={geometry.end.x}
              y2={geometry.end.y}
              stroke="transparent"
              strokeWidth={Math.max(jamb * 1.6, 12)}
              className={tool === 'select' ? 'cursor-move' : 'cursor-crosshair'}
              aria-label={t(`fiveS.opening_${opening.kind}`)}
              onPointerDown={(event) => {
                if (tool !== 'select') return;

                event.stopPropagation();
                capturePointer(event);
                onGrabOpening(opening.id);
              }}
            />
            {selected && (
              <text
                x={geometry.centre.x}
                y={geometry.centre.y - view.height * 0.016}
                textAnchor="middle"
                className="fill-blue-600 tabular-nums"
                style={{ fontSize: view.width * 0.016 }}
                pointerEvents="none"
              >
                {formatLength(toMetres(opening.width, metresPerUnit))}
              </text>
            )}
          </g>
        );
      })}

      {/*
        Corners are handles, not decoration. Dragging one moves every
        wall that ends on it, and dropping it on another joins them —
        which is how a room that never quite closed gets closed.
      */}
      {(plan.corners ?? []).map((corner) => {
        const dragging = cornerDrag?.id === corner.id;
        const joining = Boolean(dragging && cornerDrag?.over) || cornerDrag?.over === corner.id;

        return (
          <g key={corner.id}>
            <circle
              cx={corner.x}
              cy={corner.y}
              r={joining ? 9 : 5}
              fill={joining ? colours.roomSelected : colours.ink}
              pointerEvents="none"
            />
            <circle
              cx={corner.x}
              cy={corner.y}
              r={14}
              fill="transparent"
              className={tool === 'select' ? 'cursor-move' : 'cursor-crosshair'}
              aria-label={t('fiveS.corner')}
              data-testid={`five-s-corner-${corner.id}`}
              onPointerDown={(event) => {
                if (tool !== 'select') return;

                event.stopPropagation();
                capturePointer(event);
                onGrabCorner(corner.id);
              }}
            />
            {/*
              While a corner is moving, the walls on it say how long
              they now are. Dragging blind and measuring afterwards is
              how a room ends up 30 mm out.
            */}
            {dragging &&
              wallsOn(plan.walls ?? [], corner.id).map((wall) => {
                const ends = endsOf(wall, plan.corners ?? []);
                if (!ends) return null;

                return (
                  <text
                    key={wall.id}
                    x={(ends.from.x + ends.to.x) / 2}
                    y={(ends.from.y + ends.to.y) / 2 - view.height * 0.016}
                    textAnchor="middle"
                    className="fill-blue-600 tabular-nums"
                    style={{ fontSize: view.width * 0.016 }}
                    pointerEvents="none"
                  >
                    {formatLength(toMetres(wallLength(wall, plan.corners ?? []), metresPerUnit))}
                  </text>
                );
              })}
          </g>
        );
      })}

      {/*
        The wall being drawn, with its length beside it. Seeing the
        measurement while dragging is the difference between drawing a
        room and drawing a shape and measuring it afterwards.
      */}
      {drawingWall && (
        <g pointerEvents="none">
          <line
            x1={drawingWall.from.x}
            y1={drawingWall.from.y}
            x2={drawingWall.to.x}
            y2={drawingWall.to.y}
            stroke="#2563eb"
            strokeWidth={10}
            strokeLinecap="square"
            opacity={0.7}
          />
          <text
            x={(drawingWall.from.x + drawingWall.to.x) / 2}
            y={(drawingWall.from.y + drawingWall.to.y) / 2 - view.height * 0.02}
            textAnchor="middle"
            className="fill-blue-700 font-semibold tabular-nums"
            style={{ fontSize: view.width * 0.02 }}
          >
            {formatLength(
              toMetres(
                Math.hypot(
                  drawingWall.to.x - drawingWall.from.x,
                  drawingWall.to.y - drawingWall.from.y,
                ),
                metresPerUnit,
              ),
            )}
          </text>
        </g>
      )}
    </>
  );
};

export default FloorPlanStructureLayers;
