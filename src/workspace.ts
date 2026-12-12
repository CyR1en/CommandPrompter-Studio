import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { equal } from "./live/changes";
import { fileSchema, isPrompt, library, serialize, type Library, type Preset, type Kind } from "./model";
import { starter, templates, uniqueId } from "./templates";

export type Page = { lib: Library; index: number; entryKeys: number[] };
type History = { current: Page; past: Page[]; future: Page[]; group?: { field: string; time: number } };
const storageKey = "cmdp.studio.v1";
const persisted = z.object({ doc: fileSchema, index: z.int(), id: z.string().optional() });

// Keys belong to editor history only. IDs are editable and can temporarily collide.
let nextKey = 0;
function uniqueSelection(lib: Library, index: number) {
  const selected = lib.entries[index];
  return selected && !lib.entries.some((entry, i) => i !== index && entry.id === selected.id);
}

export function workspacePage(lib: Library, index = 0, previous?: Page): Page {
  const known = new Map(previous?.lib.entries.map((entry, i) => [entry, previous.entryKeys[i]]));
  const selected = lib.entries[index];
  // Reuse a selection rebuilt from JSON only when both libraries identify it unambiguously.
  if (
    previous &&
    selected &&
    !known.has(selected) &&
    equal(selected, previous.lib.entries[previous.index]) &&
    uniqueSelection(lib, index) &&
    uniqueSelection(previous.lib, previous.index)
  ) {
    known.set(selected, previous.entryKeys[previous.index]);
  }
  const entryKeys = lib.entries.map((entry) => known.get(entry) ?? ++nextKey);
  return { lib, index, entryKeys };
}

function initial(): Page {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const { doc, index, id } = persisted.parse(JSON.parse(raw));
      const lib = library(doc);
      const byId = lib.entries.findIndex((p) => p.id === id);
      return workspacePage(lib, byId >= 0 ? byId : lib.entries[index] ? index : 0);
    }
  } catch {
    /* e.g. storage restricted by the browser */
  }
  return workspacePage(starter());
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
    current: persist ? initial() : workspacePage({ entries: [] }),
    past: [],
    future: [],
  }));
  const { current, past, future } = history;
  const { lib, index, entryKeys } = current;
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
    update({ current: workspacePage(lib, index, current), past: [], future: [] });
  }

  function replace(lib: Library, index = 0) {
    const next = workspacePage(lib, index, current);
    update((h) => record(h, next));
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
    update((h) => record(h, { ...current, lib: { ...lib, entries: list } }, group));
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
    entryKeys,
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
