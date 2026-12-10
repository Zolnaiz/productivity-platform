/**
 * The 5S areas of a floor plan as an SVG layer (STATUS P2-14, split out of FiveSFloorPlanSetup's canvas): each
 * area's box in its own colour or its audit band, its number, name, owner, size and area, its 5S stage and last
 * score, the red-tag count and a draggable pin per open red tag, and the "audit due" badge.
 *
 * Drawn over the structure layer (FloorPlanStructureLayers) and under the objects. Presentational: the editor owns
 * the plan and the selection, and gets back what the person pressed on (an area to move or open a menu on, a pin
 * to drag) through the callbacks.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { auditBandFor, auditBands } from '../charts/palette';
import { FiveSRedTag, FiveSZone } from '../../types/fiveS.types';
import { isAuditDue } from './auditSchedule';
import { PIN_RADIUS, getRedTagCount, isOpenRedTag, pinPosition, redTagStatusKey, stageKeys } from './floorPlanRules';
import { areaOf, formatArea, formatSize } from './floorPlanScale';
import { CanvasColours } from './floorPlanTheme';

export interface FloorPlanZoneLayerProps {
  zones: FiveSZone[];
  /** Every area in the selection is outlined; the primary one - the one the properties panel describes - solid. */
  selectedZoneIds: string[];
  selectedZoneId: string;
  /** The areas the filters let through; the rest are faded, not hidden, so the plan keeps its shape. */
  filteredZoneIds: Set<string>;
  /** 'condition' paints each area in its audit band, so the colour is the reading rather than decoration. */
  colorMode: 'plan' | 'condition';
  colours: CanvasColours;
  /** Metres per plan unit (floorPlanScale scaleOf), for the sizes printed on each area. */
  metresPerUnit: number;
  /** Whether this person runs audits, and so sees which areas are due one. */
  showAuditControls: boolean;
  onZonePointerDown: (event: React.PointerEvent<SVGRectElement>, zone: FiveSZone) => void;
  onZoneContextMenu: (event: React.MouseEvent, zone: FiveSZone) => void;
  onRedTagPointerDown: (event: React.PointerEvent<SVGGElement>, zone: FiveSZone, redTag: FiveSRedTag, index: number) => void;
}

const FloorPlanZoneLayer: React.FC<FloorPlanZoneLayerProps> = ({
  zones,
  selectedZoneIds,
  selectedZoneId,
  filteredZoneIds,
  colorMode,
  colours,
  metresPerUnit,
  showAuditControls,
  onZonePointerDown,
  onZoneContextMenu,
  onRedTagPointerDown,
}) => {
  const { t } = useTranslation();

  return (
    <>
      {zones.map((zone) => {
        const selected = selectedZoneIds.includes(zone.id) || zone.id === selectedZoneId;
        const primary = zone.id === selectedZoneId;
        const focused = filteredZoneIds.has(zone.id);
        const paint = colorMode === 'condition' ? auditBands[auditBandFor(zone.lastAuditScore)] : zone.color;
        const redTagCount = getRedTagCount(zone);
        return (
          <g key={zone.id} opacity={focused ? 1 : 0.22}>
            <rect
              x={zone.x}
              y={zone.y}
              width={zone.width}
              height={zone.height}
              rx="8"
              fill={`${paint}24`}
              stroke={selected ? colours.ink : paint}
              strokeWidth={selected ? 3 : 2}
              strokeDasharray={primary ? '0' : selected ? '4 3' : '8 6'}
              className="cursor-move"
              onPointerDown={(event) => onZonePointerDown(event, zone)}
              onContextMenu={(event) => onZoneContextMenu(event, zone)}
            />
            <circle cx={zone.x + 24} cy={zone.y + 24} r="18" fill={paint} />
            <text x={zone.x + 24} y={zone.y + 29} textAnchor="middle" className="fill-white text-[14px] font-semibold">
              {zone.code.replace(/^\D+/, '')}
            </text>
            <text x={zone.x + 52} y={zone.y + 28} className="fill-gray-900 text-[15px] font-semibold dark:fill-gray-100">
              {zone.name}
            </text>
            <text x={zone.x + 52} y={zone.y + 50} className="fill-gray-600 text-[12px] dark:fill-gray-400">
              {zone.ownerName || t('fiveS.inspector.noOwner')}
            </text>
            {/*
              The size, on the area itself. A floor plan whose parts cannot say how large they are is a drawing;
              this is what makes a 5S score comparable across rooms and red tags per square metre a number.
            */}
            <text x={zone.x + zone.width - 14} y={zone.y + 26} textAnchor="end" className="fill-gray-500 text-[11px] tabular-nums">
              {formatSize(zone, metresPerUnit)}
            </text>
            <text
              x={zone.x + zone.width - 14}
              y={zone.y + 42}
              textAnchor="end"
              className="fill-gray-500 text-[11px] font-medium tabular-nums"
            >
              {formatArea(areaOf(zone, metresPerUnit))}
            </text>
            <text x={zone.x + 18} y={zone.y + zone.height - 18} className="fill-gray-700 text-[12px]">
              {t(`fiveS.stage.${stageKeys[zone.stage]}`)}
              {/* The score is printed whenever it exists, so colour is never the only thing carrying the reading. */}
              {zone.lastAuditScore !== undefined ? ` / ${zone.lastAuditScore}%` : ''}
            </text>
            {redTagCount > 0 && (
              <g>
                <rect x={zone.x + zone.width - 64} y={zone.y + 12} width="52" height="24" rx="12" fill="#dc2626" />
                <text
                  x={zone.x + zone.width - 38}
                  y={zone.y + 29}
                  textAnchor="middle"
                  className="fill-white text-[12px] font-semibold"
                >
                  RT {redTagCount}
                </text>
              </g>
            )}
            {/*
              A pin per open red tag. Position is information - which corner of the area the item is actually in -
              so the tags are draggable within their own area. The number is the tag's place in the area's list.
            */}
            {(zone.redTags || [])
              .map((redTag, index) => ({ redTag, spot: pinPosition(zone, redTag, index), index }))
              .filter(({ redTag }) => isOpenRedTag(redTag))
              .map(({ redTag, spot, index }) => (
                <g
                  key={redTag.id}
                  className="cursor-grab"
                  onPointerDown={(event) => onRedTagPointerDown(event, zone, redTag, index)}
                >
                  <title>{`${redTag.title} - ${t(`fiveS.redTagStatus.${redTagStatusKey(redTag.status)}`)}`}</title>
                  <circle cx={spot.x} cy={spot.y} r={PIN_RADIUS} fill={auditBands.poor} stroke={colours.paper} strokeWidth="2" />
                  <text x={spot.x} y={spot.y + 4} textAnchor="middle" className="fill-white text-[10px] font-semibold">
                    {index + 1}
                  </text>
                </g>
              ))}
            {showAuditControls && isAuditDue(zone) && (
              <g>
                <rect x={zone.x + zone.width - 68} y={zone.y + 42} width="56" height="22" rx="11" fill="#2563eb" />
                <text
                  x={zone.x + zone.width - 40}
                  y={zone.y + 57}
                  textAnchor="middle"
                  className="fill-white text-[11px] font-semibold"
                >
                  {t('fiveS.ui.badgeAudit')}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </>
  );
};

export default FloorPlanZoneLayer;
