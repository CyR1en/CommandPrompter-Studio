import { useState } from "react";

type History<T> = { current: T; past: T[]; future: T[]; group?: { field: string; time: number } };

export function record<T>(
  history: History<T>,
  current: T,
  field?: string,
  now = Date.now(),
): History<T> {
  const grouped = field && field === history.group?.field && now - history.group.time < 1000;
  return {
    current,
    past: grouped ? history.past : [...history.past.slice(-79), history.current],
    future: [],
    group: field ? { field, time: now } : undefined,
  };
}

export function useHistory<T>(initial: () => T) {
  const [history, update] = useState<History<T>>(() => ({
    current: initial(),
    past: [],
    future: [],
  }));
  function undo() {
    update((h) =>
      h.past.length
        ? { current: h.past.at(-1)!, past: h.past.slice(0, -1), future: [h.current, ...h.future] }
        : h,
    );
  }
  function redo() {
    update((h) =>
      h.future.length
        ? { current: h.future[0], past: [...h.past, h.current], future: h.future.slice(1) }
        : h,
    );
  }
  return {
    current: history.current,
    update,
    controls: { undo, redo, canUndo: !!history.past.length, canRedo: !!history.future.length },
  };
}
