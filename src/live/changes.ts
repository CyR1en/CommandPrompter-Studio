import { isPrompt, library, rawEntry, serialize, type Library, type Preset } from "../model";

export type Change = { id: string; before?: Preset; after?: Preset };
export type Changes = {
  entries: Change[];
  reordered: boolean;
  metadata: boolean;
  actions: boolean;
  count: number;
};

export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  return keys(a, b).every((key) => equal(value(a, key), value(b, key)));
}

function keys(a: object, b: object) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])];
}
function value(object: object, key: string): unknown {
  return Object.hasOwn(object, key) ? (object as Record<string, unknown>)[key] : undefined;
}

export function fields({ before, after }: Change) {
  const rows: { name: string; before?: string; after?: string }[] = [];
  function collect(name: string, a: unknown, b: unknown) {
    if (equal(a, b)) return;
    if (
      a &&
      b &&
      typeof a === "object" &&
      typeof b === "object" &&
      Array.isArray(a) === Array.isArray(b)
    ) {
      for (const key of keys(a, b))
        collect(
          Array.isArray(a) ? name + "[" + key + "]" : [name, key].filter(Boolean).join("."),
          value(a, key),
          value(b, key),
        );
    } else {
      rows.push({
        name: name || "Preset",
        before: JSON.stringify(a, null, 2),
        after: JSON.stringify(b, null, 2),
      });
    }
  }
  collect("", before && rawEntry(before), after && rawEntry(after));
  return rows;
}

function index(lib: Library) {
  return new Map(lib.entries.map((entry) => [entry.id, entry]));
}

// Replace matches in place, append genuinely new IDs, and never silently collapse duplicates.
export function importIntoDraft(current: Library, source: Library) {
  const existing = index(current);
  const incoming = index(source);
  if (existing.size !== current.entries.length || incoming.size !== source.entries.length) return;
  const added = source.entries.filter((item) => !existing.has(item.id));
  const entries = current.entries.map((item) => incoming.get(item.id) ?? item).concat(added);
  return {
    library: {
      ...current,
      entries,
      gates: current.gates || source.gates,
      conditional: current.conditional || source.conditional,
    },
    selected: Math.max(
      0,
      entries.findIndex((p) => p.id === source.entries[0]?.id),
    ),
    matched: incoming.size - added.length,
  };
}

function ordering(lib: Library) {
  return library(serialize(lib)).entries.map(({ id }) => id);
}

function reordered(before: Library, after: Library) {
  const a = ordering(before);
  const b = ordering(after);
  const previous = new Set(a);
  const current = new Set(b);
  return !equal(
    a.filter((id) => current.has(id)),
    b.filter((id) => previous.has(id)),
  );
}

export function changes(before: Library, after: Library): Changes {
  const original = index(before);
  const edited = index(after);
  const entries: Change[] = [];
  for (const item of after.entries) {
    const old = original.get(item.id);
    if (!equal(old, item)) entries.push({ id: item.id, before: old, after: item });
  }
  for (const item of before.entries) {
    if (!edited.has(item.id)) entries.push({ id: item.id, before: item });
  }
  const order = reordered(before, after);
  const metadata =
    before.schema !== after.schema ||
    !!before.gates !== !!after.gates ||
    !!before.conditional !== !!after.conditional;
  const actions =
    entries.some(({ before, after }) => (before && !isPrompt(before)) || (after && !isPrompt(after))) ||
    (order &&
      reordered(
        { entries: before.entries.filter((p) => !isPrompt(p)) },
        { entries: after.entries.filter((p) => !isPrompt(p)) },
      ));
  return {
    entries,
    reordered: order,
    metadata,
    actions,
    count: entries.length + Number(order) + Number(metadata),
  };
}

export type Resolution = "draft" | "server";

// Merge at preset granularity. Never combine parts of two independently edited commands.
export function merge(
  base: Library,
  draft: Library,
  server: Library,
  resolutions: Map<string, Resolution>,
) {
  const original = index(base);
  const ours = index(draft);
  const theirs = index(server);
  const conflicts: Change[] = [];
  const entries: Preset[] = [];
  const ownOrder = reordered(base, draft);
  const order = ownOrder ? [draft, server] : [server, draft];
  for (const id of new Set(order.flatMap(ordering))) {
    const before = original.get(id);
    const mine = ours.get(id);
    const latest = theirs.get(id);
    let keep = latest;
    if (equal(latest, before)) keep = mine;
    else if (!equal(mine, before) && !equal(mine, latest)) {
      conflicts.push({ id, before: latest, after: mine });
      if (resolutions.get(id) === "draft") keep = mine;
    }
    if (keep) entries.push(keep);
  }
  const lib: Library = {
    ...server,
    schema: draft.schema !== base.schema ? draft.schema : server.schema,
    gates: draft.gates || server.gates,
    conditional: draft.conditional || server.conditional,
    entries,
  };
  return { lib, conflicts, unresolved: conflicts.some((c) => !resolutions.has(c.id)) };
}
