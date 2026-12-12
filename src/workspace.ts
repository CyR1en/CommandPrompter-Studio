import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { fileSchema, isPrompt, library, serialize, type Library, type Preset, type Kind } from "./model";
import { starter, templates, uniqueId } from "./templates";

export type Page = { lib: Library; index: number };
type History = { current: Page; past: Page[]; future: Page[]; group?: { field: string; time: number } };
const storageKey = "cmdp.studio.v1";
const persisted = z.object({ doc: fileSchema, index: z.int(), id: z.string().optional() });
function initial(): Page {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const { doc, index, id } = persisted.parse(JSON.parse(raw));
      const lib = library(doc);
      const byId = lib.entries.findIndex((p) => p.id === id);
      return { lib, index: byId >= 0 ? byId : lib.entries[index] ? index : 0 };
    }
  } catch {
    /* e.g. storage restricted by the browser */
  }
  return { lib: starter(), index: 0 };
}
export function record(history: History, current: Page, field?: string, now = Date.now()): History {
  const grouped = field && field === history.group?.field && now - history.group.time < 1000;
  return {
    current,
    past: grouped ? history.past : [...history.past.slice(-79), history.current],
    future: [],
    group: field ? { field, time: now } : undefined,
  };
}

export function useWorkspace(persist = true) {
  const [history, update] = useState<History>(() => ({
    current: persist ? initial() : { lib: { entries: [] }, index: 0 },
    past: [],
    future: [],
  }));
  const { current, past, future } = history;
  const { lib, index } = current;
  const active: Preset | undefined = lib.entries[index];
  const [saved, setSaved] = useState(true);
  const firstLoad = useRef(true);
  useEffect(() => {
    if (!persist) return;
    try {
      // A tab opened by a pairing link must not rewrite a different tab's saved library.
      if (firstLoad.current) {
        firstLoad.current = false;
        if (localStorage.getItem(storageKey) !== null) return;
      }
      localStorage.setItem(storageKey, JSON.stringify({ doc: serialize(lib), index, id: active?.id }));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [persist, lib, index, active?.id]);

  function reset(lib: Library, index = 0) {
    update({ current: { lib, index }, past: [], future: [] });
  }

  function replace(lib: Library, index = 0) {
    update((h) => record(h, { lib, index }));
  }
  function select(index: number) {
    update((h) => ({ ...h, current: { ...h.current, index }, group: undefined }));
  }
  function edit(p: Preset) {
    const el = document.activeElement;
    const group =
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? el.id || el.getAttribute("aria-label") || undefined
        : undefined;
    const list = lib.entries.with(index, p);
    update((h) => record(h, { lib: { ...lib, entries: list }, index }, group));
  }
  function add(kind: Kind, id: string) {
    replace({ ...lib, entries: [...lib.entries, { ...templates[kind], id }] }, lib.entries.length);
  }
  function remove(idx: number) {
    const entries = lib.entries.filter((_, i) => i !== idx);
    const next = idx < index ? index - 1 : Math.min(index, entries.length - 1);
    replace({ ...lib, entries }, Math.max(0, next));
  }
  function duplicate(idx: number) {
    const p = lib.entries[idx];
    const id = uniqueId(p.id.slice(0, 58) + "_copy", lib.entries);
    replace({ ...lib, entries: lib.entries.toSpliced(idx + 1, 0, { ...p, id }) }, idx + 1);
  }
  function reorder(from: number, to: number) {
    const entries = lib.entries.slice();
    if (
      !entries[from] ||
      !entries[to] ||
      isPrompt(entries[from]) !== isPrompt(entries[to]) ||
      from === to
    )
      return;
    entries.splice(to, 0, ...entries.splice(from, 1));
    replace({ ...lib, entries }, to);
  }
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
    lib,
    index,
    active,
    saved,
    select,
    reset,
    replace,
    edit,
    add,
    remove,
    duplicate,
    reorder,
    undo,
    redo,
    canUndo: !!past.length,
    canRedo: !!future.length,
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
