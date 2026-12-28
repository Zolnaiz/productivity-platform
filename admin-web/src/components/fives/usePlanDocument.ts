/**
 * The floor plans an editor has open: the one on the canvas, the list it is picked from, its undo steps, and getting
 * every change to the server.
 *
 * Used by FiveSFloorPlanSetup, which decides what a change is; this decides what becomes of it. Unsaved changes and
 * undo steps belong to one plan each: kept as if there were only one, an undo on the second floor brought back and
 * saved the first, and a change the server had refused was lost once another floor was edited.
 */
import { useEffect, useRef, useState } from 'react';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import { FiveSLayoutPlan } from '../../types/fiveS.types';

/** Steps of undo kept in memory. Fifty is far more than anyone reaches for. */
const HISTORY_LIMIT = 50;

/**
 * How long a settled plan waits before being saved.
 *
 * A pointer drag fires an update per frame. Without this the editor sent a PATCH per frame, and their responses could
 * land out of order.
 */
const SAVE_DEBOUNCE_MS = 600;

export interface PlanChangeOptions {
  /** Part of a gesture whose undo step is already recorded (`recordStep`). */
  skipHistory?: boolean;
}

const withStep = (steps: FiveSLayoutPlan[], plan: FiveSLayoutPlan) => [...steps.slice(-(HISTORY_LIMIT - 1)), plan];

export const usePlanDocument = () => {
  const [plan, setPlan] = useState<FiveSLayoutPlan | null>(null);
  const [plans, setPlans] = useState<FiveSLayoutPlan[]>([]);
  const [history, setHistory] = useState<FiveSLayoutPlan[]>([]);
  const [future, setFuture] = useState<FiveSLayoutPlan[]>([]);
  /** The last save of some plan was refused or never arrived. */
  const [saveFailed, setSaveFailed] = useState(false);

  /** Changed plans not yet sent, or sent and refused, by plan. */
  const unsaved = useRef(new Map<string, FiveSLayoutPlan>());
  const refused = useRef(new Set<string>());
  const saveTimer = useRef<number | null>(null);
  /** The plan on the canvas, for callbacks that outlive the render they were made in. */
  const openId = useRef<string | null>(null);

  const stopTimer = () => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
  };

  /** Sends what is waiting now rather than at the end of the pause. */
  const flush = () => {
    stopTimer();
    const waiting = [...unsaved.current.values()];
    unsaved.current.clear();

    for (const sent of waiting) {
      fiveSLayoutService.savePlan(sent).then(
        () => {
          refused.current.delete(sent.id);
          setSaveFailed(refused.current.size > 0);
        },
        () => {
          // Said, and kept to be sent again with the next change - unless a newer one of the same plan is already
          // waiting, which carries this one with it.
          refused.current.add(sent.id);
          setSaveFailed(true);
          if (!unsaved.current.has(sent.id)) unsaved.current.set(sent.id, sent);
        },
      );
    }
  };

  // Never leave a coalesced edit unsaved when the page is closed or the editor goes away.
  useEffect(() => {
    const waiting = unsaved.current;
    const sendRest = () => {
      for (const rest of waiting.values()) void fiveSLayoutService.savePlan(rest).catch(() => undefined);
      waiting.clear();
    };

    window.addEventListener('pagehide', sendRest);
    return () => {
      window.removeEventListener('pagehide', sendRest);
      stopTimer();
      sendRest();
    };
  }, []);

  /** Forgets what one plan had waiting: it was removed, or replaced on the server. */
  const forgetUnsaved = (id: string) => {
    unsaved.current.delete(id);
    refused.current.delete(id);
    setSaveFailed(refused.current.size > 0);
  };

  /** Puts a plan on the canvas. Its undo steps start afresh unless it is the one already there. */
  const open = (next: FiveSLayoutPlan) => {
    if (next.id !== openId.current) {
      setHistory([]);
      setFuture([]);
    }
    openId.current = next.id;
    setPlan(next);
    setPlans((current) =>
      current.some((item) => item.id === next.id)
        ? current.map((item) => (item.id === next.id ? next : item))
        : [...current, next],
    );
  };

  /** Opens a plan as the server gave it - or as it was left here, while a change to it is still to be saved. */
  const openRead = (read: FiveSLayoutPlan) => {
    const shown = unsaved.current.get(read.id) ?? read;
    open(shown);
    return shown;
  };

  /** Takes the plans as read from the server, staying on the open one; answers the plan now on the canvas. */
  const load = (loaded: FiveSLayoutPlan[]) => {
    setPlans(loaded);
    return openRead(loaded.find((item) => item.id === openId.current) ?? loaded[0]);
  };

  /** Takes a deleted plan off the list and opens the first of the rest. */
  const drop = (id: string) => {
    const remaining = plans.filter((item) => item.id !== id);
    forgetUnsaved(id);
    setPlans(remaining);
    open(remaining[0]);
    return remaining[0];
  };

  const commit = (next: FiveSLayoutPlan) => {
    // `open` keeps the picker's entry current too, or a renamed floor keeps its old name there.
    open(next);
    unsaved.current.set(next.id, next);
    stopTimer();
    saveTimer.current = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
  };

  /** One undo step for a whole gesture: a pointer drag fires many changes. */
  const recordStep = () => {
    if (!plan) return;
    setHistory((steps) => withStep(steps, plan));
    setFuture([]);
  };

  const update = (build: (current: FiveSLayoutPlan) => FiveSLayoutPlan, options?: PlanChangeOptions) => {
    if (!plan) return;
    if (!options?.skipHistory) recordStep();
    commit({ ...build(plan), updatedAt: new Date().toISOString() });
  };

  /** Answers whether there was a step to go back to. */
  const undo = () => {
    if (!plan || !history.length) return false;
    setHistory(history.slice(0, -1));
    setFuture([plan, ...future.slice(0, HISTORY_LIMIT - 1)]);
    commit(history[history.length - 1]);
    return true;
  };

  const redo = () => {
    if (!plan || !future.length) return false;
    const [next, ...rest] = future;
    setFuture(rest);
    setHistory(withStep(history, plan));
    commit(next);
    return true;
  };

  /**
   * Replaces the whole open plan (a reset, an import), as one step that can be undone.
   *
   * The waiting save is dropped first, so it cannot land afterwards and undo the replacement. When the replacement
   * fails nothing was replaced, and what was waiting is sent after all rather than lost with it.
   */
  const replace = async (request: () => Promise<FiveSLayoutPlan>) => {
    const id = plan?.id ?? '';
    const waiting = unsaved.current.get(id);
    unsaved.current.delete(id);
    try {
      const replaced = await request();
      recordStep();
      open(replaced);
      return replaced;
    } catch (error) {
      if (waiting && !unsaved.current.has(id)) {
        unsaved.current.set(id, waiting);
        flush();
      }
      throw error;
    }
  };

  return {
    plan,
    plans,
    saveFailed,
    canUndo: history.length > 0,
    canRedo: future.length > 0,
    load,
    open,
    openRead,
    drop,
    update,
    undo,
    redo,
    recordStep,
    replace,
    flush,
    forgetUnsaved,
  };
};
