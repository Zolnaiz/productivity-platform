/**
 * What the 5S floor-plan canvas draws over the plan without being part of it (STATUS P2-14, split out of
 * FiveSFloorPlanSetup): the outline around a multi-selection, the scale bar, the line being measured to calibrate
 * the scale, and the rubber band a drag draws; then, in FloorPlanResizeHandles, the four corners of the selected
 * area or object.
 *
 * The overlays take no pointer events, so a press always reaches the plan underneath. The handles do: pressing
 * one starts a resize, which the editor carries out.
 */
import React from 'react';
import { ResizeCorner, resizeCorners } from './floorPlanGeometry';
import { formatLength, niceBarLength, toMetres, toUnits } from './floorPlanScale';
import { CanvasColours } from './floorPlanTheme';
import { Viewport } from './floorPlanViewport';

type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

/** Selection blue: the same as the selected room's outline in the light theme, in both themes. */
const SELECTION = '#2563eb';
/** Calibration red: a measurement in progress, never mistaken for a wall. */
const MEASURING = '#dc2626';

export interface FloorPlanOverlaysProps {
  /** The part of the plan on screen; the scale bar is pinned to its corner and sized by it. */
  view: Viewport;
  colours: CanvasColours;
  metresPerUnit: number;
  /** The box around every selected area, drawn only when more than one is selected. */
  selectionOutline: Box | null;
  selectedCount: number;
  /** The line drawn along a wall of known length to set the scale (floorPlanScale calibrate). */
  calibration: { from: Point; to: Point } | null;
  /** The rubber band of a drag that selects everything it touches. */
  marquee: Box | null;
}

export const FloorPlanOverlays: React.FC<FloorPlanOverlaysProps> = ({
  view,
  colours,
  metresPerUnit,
  selectionOutline,
  selectedCount,
  calibration,
  marquee,
}) => {
  /*
    The scale bar is pinned to the corner of the view rather than to the plan, so it stays put while the plan moves
    under it. It is the one thing that makes a printed or screenshotted plan measurable by somebody who did not draw
    it: a round length (niceBarLength) near a quarter of the view wide.
  */
  const metres = niceBarLength(toMetres(view.width, metresPerUnit));
  const barUnits = toUnits(metres, metresPerUnit);
  const left = view.x + view.width * 0.02;
  const bottom = view.y + view.height * 0.96;
  const tick = view.height * 0.014;
  const stroke = view.width * 0.002;

  return (
    <>
      {selectionOutline && selectedCount > 1 && (
        <rect
          x={selectionOutline.x - 4}
          y={selectionOutline.y - 4}
          width={selectionOutline.width + 8}
          height={selectionOutline.height + 8}
          fill="none"
          stroke={SELECTION}
          strokeWidth="1.5"
          strokeDasharray="6 4"
          pointerEvents="none"
        />
      )}

      <g pointerEvents="none" data-testid="five-s-scale-bar">
        <line x1={left} y1={bottom} x2={left + barUnits} y2={bottom} stroke={colours.measure} strokeWidth={stroke} />
        <line x1={left} y1={bottom - tick} x2={left} y2={bottom + tick} stroke={colours.measure} strokeWidth={stroke} />
        <line
          x1={left + barUnits}
          y1={bottom - tick}
          x2={left + barUnits}
          y2={bottom + tick}
          stroke={colours.measure}
          strokeWidth={stroke}
        />
        <text
          x={left + barUnits / 2}
          y={bottom - tick * 1.6}
          textAnchor="middle"
          className="fill-gray-600 font-medium tabular-nums"
          style={{ fontSize: view.width * 0.016 }}
        >
          {formatLength(metres)}
        </text>
      </g>

      {calibration && (
        <g pointerEvents="none">
          <line
            x1={calibration.from.x}
            y1={calibration.from.y}
            x2={calibration.to.x}
            y2={calibration.to.y}
            stroke={MEASURING}
            strokeWidth={view.width * 0.003}
          />
          <circle cx={calibration.from.x} cy={calibration.from.y} r={view.width * 0.005} fill={MEASURING} />
          <circle cx={calibration.to.x} cy={calibration.to.y} r={view.width * 0.005} fill={MEASURING} />
        </g>
      )}

      {/* `pointer-events` off so the band never swallows the release that ends it. */}
      {marquee && (
        <rect
          x={marquee.x}
          y={marquee.y}
          width={marquee.width}
          height={marquee.height}
          fill={`${SELECTION}18`}
          stroke={SELECTION}
          strokeWidth="1"
          pointerEvents="none"
        />
      )}
    </>
  );
};

export interface FloorPlanResizeHandlesProps {
  /** The selected area or object; no handles without one. */
  box: Box | null;
  colours: CanvasColours;
  onGrab: (event: React.PointerEvent<SVGRectElement>, corner: ResizeCorner) => void;
}

/** A square on each corner of the selected box; dragging one resizes it from that corner. */
export const FloorPlanResizeHandles: React.FC<FloorPlanResizeHandlesProps> = ({ box, colours, onGrab }) => {
  if (!box) return null;
  return (
    <>
      {resizeCorners.map(({ corner, cursor }) => {
        const cx = corner === 'nw' || corner === 'sw' ? box.x : box.x + box.width;
        const cy = corner === 'nw' || corner === 'ne' ? box.y : box.y + box.height;
        return (
          <rect
            key={corner}
            data-testid={`five-s-resize-${corner}`}
            x={cx - 6}
            y={cy - 6}
            width="12"
            height="12"
            rx="2"
            fill={colours.paper}
            stroke={colours.roomSelected}
            strokeWidth="2"
            style={{ cursor }}
            onPointerDown={(event) => onGrab(event, corner)}
          />
        );
      })}
    </>
  );
};
