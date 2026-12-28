/**
 * The right-click menu of the 5S floor-plan canvas (STATUS P2-14, split out of FiveSFloorPlanSetup): duplicate,
 * copy, paste, zoom to an area, stacking order of an object, delete.
 *
 * An HTML overlay rather than SVG: it has to sit above the canvas at a fixed size whatever the zoom, and be usable
 * from the keyboard, which SVG shapes are not. It opens with its first usable item focused; the arrow keys move
 * between items, and Escape (the editor's shortcut handler) or a click outside closes it.
 *
 * The editor says what is possible for the current selection and carries each action out; the menu only lists them.
 */
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { OrderMove } from './floorPlanOrder';

export interface CanvasMenuActions {
  duplicate: () => void;
  copy: () => void;
  paste: () => void;
  zoomTo: () => void;
  reorder: (move: OrderMove) => void;
  remove: () => void;
}

export interface FloorPlanContextMenuProps {
  /** Where the pointer was, in screen pixels. */
  position: { x: number; y: number };
  /** One area or more is selected: they can be duplicated, copied and deleted together, as the shortcuts do. */
  hasZone: boolean;
  /** Exactly one area is selected, so there is one to zoom to. */
  canZoomTo: boolean;
  /** An object is selected: it can be restacked and deleted. */
  hasObject: boolean;
  canPaste: boolean;
  /** Whether the selected object can move that way; false at the top or bottom of the stack. */
  canReorder: (move: OrderMove) => boolean;
  actions: CanvasMenuActions;
  /** Runs an item's action and closes the menu. */
  onRun: (action: () => void) => void;
  onClose: () => void;
}

interface MenuItem {
  label: string;
  /** The keyboard shortcut that does the same, shown so it can be learned. */
  hint?: string;
  destructive?: boolean;
  enabled: boolean;
  run: () => void;
}

const FloorPlanContextMenu: React.FC<FloorPlanContextMenuProps> = ({
  position,
  hasZone,
  canZoomTo,
  hasObject,
  canPaste,
  canReorder,
  actions,
  onRun,
  onClose,
}) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);

  const items: MenuItem[] = [
    { label: t('fiveS.menu.duplicate'), hint: 'Ctrl+D', enabled: hasZone, run: actions.duplicate },
    { label: t('fiveS.menu.copy'), hint: 'Ctrl+C', enabled: hasZone, run: actions.copy },
    { label: t('fiveS.menu.paste'), hint: 'Ctrl+V', enabled: canPaste, run: actions.paste },
    { label: t('fiveS.menu.zoomTo'), enabled: canZoomTo, run: actions.zoomTo },
    { label: t('fiveS.menu.bringForward'), enabled: hasObject && canReorder('forward'), run: () => actions.reorder('forward') },
    { label: t('fiveS.menu.bringToFront'), enabled: hasObject && canReorder('front'), run: () => actions.reorder('front') },
    { label: t('fiveS.menu.sendBackward'), enabled: hasObject && canReorder('backward'), run: () => actions.reorder('backward') },
    { label: t('fiveS.menu.sendToBack'), enabled: hasObject && canReorder('back'), run: () => actions.reorder('back') },
    { label: t('fiveS.menu.delete'), hint: 'Del', destructive: true, enabled: hasZone || hasObject, run: actions.remove },
  ];

  const usable = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];

  // Opened by the pointer or the keyboard's menu key alike, so focus goes in: otherwise the keyboard cannot reach it.
  useEffect(() => {
    usable()[0]?.focus();
  }, [position.x, position.y]);

  const moveFocus = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = usable();
    if (!buttons.length) return;
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(at + step + buttons.length) % buttons.length].focus();
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div
        ref={menuRef}
        role="menu"
        aria-label={t('fiveS.canvasMenu')}
        className="fixed z-50 min-w-[13rem] rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
        style={{ left: position.x, top: position.y }}
        onKeyDown={moveFocus}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={!item.enabled}
            className={`flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left text-sm focus:outline-none focus-visible:bg-gray-100 disabled:opacity-35 dark:focus-visible:bg-gray-800 ${
              item.destructive
                ? 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30'
                : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'
            }`}
            onClick={() => onRun(item.run)}
          >
            <span>{item.label}</span>
            {item.hint && <span className="font-mono text-[11px] text-gray-600 dark:text-gray-400">{item.hint}</span>}
          </button>
        ))}
      </div>
    </>
  );
};

export default FloorPlanContextMenu;
