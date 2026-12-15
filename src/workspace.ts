import { useEffect, useRef, useState } from "react";
import { record, useHistory } from "./history";
import { z } from "zod";
import { equal } from "./live/changes";
import { fileSchema, isPrompt, library, serialize, type Library, type Preset, type Kind } from "./model";
import { starter, templates, uniqueId } from "./templates";

export type Page = { lib: Library; index: number; entryKeys: number[] };
const storageKey = "cmdp.studio.v1";
const persisted = z.object({
  version: z.int().default(1),
  doc: fileSchema,
  index: z.int(),
  id: z.string().optional(),
});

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

type StoredWorkspace = z.infer<typeof persisted>;
const emptyWorkspace: StoredWorkspace = { version: 2, doc: serialize({ entries: [] }), index: 0 };

function parseStoredWorkspace(raw: string | null): StoredWorkspace | undefined {
  if (raw === null) return emptyWorkspace;
  try {
    const saved = persisted.parse(JSON.parse(raw));
    // Earlier releases saved this selection on first visit, even without an edit.
    // Leave that record untouched until the user makes a change in this tab.
    if (
      saved.version === 1 &&
      saved.index === 0 &&
      saved.id === templates.anvil.id &&
      equal(saved.doc, serialize(starter()))
    )
      return emptyWorkspace;
    return saved;
  } catch {
    // A malformed record leaves the saved contents unknown.
    return undefined;
  }
}

function createWorkspaceReader() {
  // Recheck the key on every failed write, but validate each unchanged snapshot only once.
  let cached: { raw: string | null; saved: StoredWorkspace | undefined } | undefined;
  return () => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (cached?.raw !== raw) cached = { raw, saved: parseStoredWorkspace(raw) };
      return cached.saved;
    } catch {
      return undefined;
    }
  };
}

function initial(saved: StoredWorkspace | undefined): Page {
  if (!saved || saved === emptyWorkspace) return workspacePage({ entries: [] });
  const lib = library(saved.doc);
  const byId = lib.entries.findIndex((p) => p.id === saved.id);
  return workspacePage(lib, byId >= 0 ? byId : lib.entries[saved.index] ? saved.index : 0);
}

export function useWorkspace(persist = true) {
  const [readStored] = useState(createWorkspaceReader);
  const { current, update, controls } = useHistory(() =>
    persist ? initial(readStored()) : workspacePage({ entries: [] }),
  );
  const { lib, index, entryKeys } = current;
  const active: Preset | undefined = lib.entries[index];
  const [saveStatus, setSaveStatus] = useState<"saved" | "unavailable" | "unsaved">("saved");
  const firstLoad = useRef(true);
  // A blank library can be restored by deleting its last new preset as well as by undo.
  const cleanBlank = useRef(lib.entries.length ? null : lib);
  useEffect(() => {
    if (!persist) return;
    const opening = firstLoad.current;
    firstLoad.current = false;
    const doc = serialize(lib);
    try {
      // A tab opened by a pairing link must not rewrite a different tab's saved library.
      if (opening && localStorage.getItem(storageKey) !== null) return;
      localStorage.setItem(storageKey, JSON.stringify({ version: 2, doc, index, id: active?.id }));
      cleanBlank.current = lib.entries.length ? null : lib;
      setSaveStatus("saved");
    } catch {
      if (opening) {
        setSaveStatus("unavailable");
        return;
      }
      // Another tab can replace or clear the saved copy before or after this failed write.
      function checkStoredCopy(event?: StorageEvent) {
        if (event && event.key !== null && event.key !== storageKey) return;
        const stored = readStored();
        const unchanged = stored
          ? equal(stored.doc, doc)
          : cleanBlank.current !== null && equal(serialize(cleanBlank.current), doc);
        setSaveStatus(unchanged ? "unavailable" : "unsaved");
      }
      checkStoredCopy();
      window.addEventListener("storage", checkStoredCopy);
      return () => window.removeEventListener("storage", checkStoredCopy);
    }
  }, [persist, lib, index, active?.id, readStored]);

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
  return {
    lib,
    index,
    entryKeys,
    active,
    saved: saveStatus === "saved",
    hasUnsavedChanges: saveStatus === "unsaved",
    select,
    reset,
    replace,
    edit,
    add,
    remove,
    duplicate,
    reorder,
    ...controls,
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
