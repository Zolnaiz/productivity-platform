/**
 * Which part of the floor plan the canvas shows: the wheel zooms at the pointer; the middle button, or space held,
 * drags the paper. The arithmetic is floorPlanViewport.ts; FiveSFloorPlanSetup draws the result.
 */
import React, { useEffect, useRef, useState } from 'react';
import { capturePointer } from './floorPlanGeometry';
import { FULL_VIEW, Viewport, distanceInView, panBy, pointInView, zoomAt } from './floorPlanViewport';

export const useFloorPlanView = () => {
  /** Which part of the plan the pane is showing. */
  const [view, setView] = useState<Viewport>(FULL_VIEW);
  /** A pan in progress, in client pixels, so the delta can be measured. */
  const panRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);

  /**
   * Space holds the pan gesture, the way it does in a drawing tool.
   *
   * Registered on the window rather than the canvas because the canvas is an
   * SVG that does not take focus, and a person reaches for space while looking
   * at the plan rather than after clicking it. Repeat events are ignored so
   * holding the key does not churn state sixty times a second.
   */
  useEffect(() => {
    const target = (event: KeyboardEvent) => event.target;

    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      const focused = target(event);
      if (focused instanceof Element && focused.closest('input, textarea, select, button, [contenteditable="true"]')) {
        return;
      }

      event.preventDefault();
      setSpaceHeld(true);
    };

    const up = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      setSpaceHeld(false);
      panRef.current = null;
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);

    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  /**
   * Wheel to zoom, at the pointer.
   *
   * Attached by hand rather than with React's `onWheel`, which registers a
   * *passive* listener: `preventDefault` inside one does nothing, the browser
   * says so in the console, and the page scrolls away underneath while you are
   * trying to zoom. Only a listener registered with `passive: false` can hold
   * the page still. jsdom does not enforce passive, so this was found by
   * opening the plan rather than by a test.
   *
   * A trackpad pinch arrives here as `ctrl+wheel`, so it needs no separate
   * handling — the same code zooms for both.
   *
   * `view` is read through a ref so the listener is not torn down and rebuilt
   * on every zoom, which would drop wheel events mid-gesture.
   */
  const viewRef = useRef(view);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  /**
   * Held in state rather than read from the ref, so the listener below is
   * attached when the element actually mounts.
   *
   * Keying that effect on `plan` was not enough: the canvas also waits on
   * `loading`, which clears in a separate update, so the effect could run with
   * the ref still null and never run again. Whether the wheel worked then came
   * down to which state landed first.
   */
  const [canvasNode, setCanvasNode] = useState<SVGSVGElement | null>(null);

  useEffect(() => {
    const canvas = canvasNode;
    if (!canvas) return undefined;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();

      const rect = canvas.getBoundingClientRect();
      const focus = pointInView(viewRef.current, rect, event.clientX, event.clientY);
      // A fixed ratio per notch, so in and back out lands where it started.
      const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;

      setView((current) => zoomAt(current, factor, focus.x, focus.y));
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvasNode]);

  /** Middle button, or space held: the two ways a canvas is expected to pan. */
  const startPanIfRequested = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 1 && !spaceHeld) return false;

    event.preventDefault();
    capturePointer(event);
    panRef.current = { clientX: event.clientX, clientY: event.clientY };
    return true;
  };

  const endPan = () => {
    panRef.current = null;
  };

  const isPanning = () => panRef.current !== null;

  /** Moves the paper with the pointer while a pan is on; answers whether one is. */
  const panTo = (event: React.PointerEvent<SVGSVGElement>) => {
    const from = panRef.current;
    if (!from) return false;

    const moved = distanceInView(
      view,
      event.currentTarget.getBoundingClientRect(),
      event.clientX - from.clientX,
      event.clientY - from.clientY,
    );
    panRef.current = { clientX: event.clientX, clientY: event.clientY };
    setView((current) => panBy(current, moved.x, moved.y));
    return true;
  };

  return { view, setView, spaceHeld, setCanvasNode, startPanIfRequested, panTo, isPanning, endPan };
};
