import { unzipSync } from "fflate";
import { maxPackBytes, type Definition, type Model, type ResourcePack } from "./models";
import { display, facesOf, type TextureSource } from "./geometry";
import sheet from "../generated/items.json";

const MiB = 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });
const unsupported: Definition = { kind: "unsupported" };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function location(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    !/^(?:[a-z0-9._-]+:)?[a-z0-9._/-]+$/.test(value)
  )
    return;
  return value.includes(":") ? value : "minecraft:" + value;
}

function numeric(value: unknown) {
  if (typeof value === "number" && Number.isFinite(Math.fround(value))) return Math.fround(value);
}

// Compile only the GUI branch and the components CommandPrompter can actually set.
// Unknown rules stay local to that branch, so another variant can still render.
function definition(node: unknown, variants: Set<number>, depth = 0): Definition {
  if (!object(node) || depth > 24) return unsupported;
  const child = (value: unknown) => definition(value, variants, depth + 1);
  const property = location(node.property);
  switch (location(node.type)) {
    case "minecraft:model": {
      const id = location(node.model);
      return id ? { kind: "model", id } : unsupported;
    }
    case "minecraft:empty":
      return { kind: "empty" };
    case "minecraft:composite":
      if (!Array.isArray(node.models) || node.models.length > 32) return unsupported;
      return { kind: "composite", parts: node.models.map(child) };
    case "minecraft:select": {
      // These selectors read optional components (or strings) the plugin doesn't set.
      if (
        property === "minecraft:custom_model_data" ||
        property === "minecraft:trim_material" ||
        property === "minecraft:block_state" ||
        property === "minecraft:charge_type"
      )
        return child(node.fallback);
      if (property !== "minecraft:display_context" || !Array.isArray(node.cases)) return unsupported;
      for (const entry of node.cases) {
        if (
          object(entry) &&
          (entry.when === "gui" || (Array.isArray(entry.when) && entry.when.includes("gui")))
        )
          return child(entry.model);
      }
      return child(node.fallback);
    }
    case "minecraft:condition":
      if (
        property === "minecraft:has_component" &&
        location(node.component) === "minecraft:custom_model_data"
      )
        return { kind: "has-data", present: child(node.on_true), absent: child(node.on_false) };
      if (property === "minecraft:using_item" || property === "minecraft:custom_model_data")
        return child(node.on_false);
      return unsupported;
    case "minecraft:range_dispatch": {
      if (property !== "minecraft:custom_model_data" || !Array.isArray(node.entries)) return unsupported;
      // Only floats[0] is supplied. Missing indices in the client read as zero.
      const scale = (node.index ?? 0) === 0 ? numeric(node.scale ?? 1) : 0;
      if (scale === undefined) return unsupported;
      const entries = [];
      for (const entry of node.entries) {
        if (!object(entry)) return unsupported;
        const threshold = numeric(entry.threshold);
        if (threshold === undefined) return unsupported;
        const data = Math.ceil(Math.fround(threshold / scale));
        if (data > 0 && data <= 2147483647) variants.add(data);
        entries.push({ threshold, model: child(entry.model) });
      }
      entries.sort((a, b) => a.threshold - b.threshold);
      return { kind: "range", entries, scale, fallback: child(node.fallback) };
    }
    default:
      return unsupported;
  }
}

function readModel(json: Record<string, unknown>): Model | undefined {
  const textures = new Map<string, string>();
  if (object(json.textures)) {
    const keys = Object.keys(json.textures);
    if (keys.length > 512) return;
    for (const key of keys) {
      const value = json.textures[key];
      const ref = object(value) ? value.sprite : value;
      if (typeof ref !== "string" || ref.length > 512) continue;
      const resource = ref.startsWith("#") ? ref : location(ref);
      if (resource) textures.set(key, resource);
    }
  }
  const overrides = [];
  if (Array.isArray(json.overrides)) {
    for (const entry of json.overrides) {
      if (!object(entry) || !object(entry.predicate) || Object.keys(entry.predicate).length !== 1)
        continue;
      const threshold = numeric(entry.predicate.custom_model_data);
      const model = location(entry.model);
      if (model && threshold !== undefined) overrides.push({ threshold, model });
    }
  }
  return {
    parent: location(json.parent),
    geometry: facesOf(json.elements),
    gui: display(json.display),
    light: json.gui_light === "front" || json.gui_light === "side" ? json.gui_light : undefined,
    textures,
    overrides,
  };
}

function firstFrame(metadata: Uint8Array, sheetWidth: number, sheetHeight: number) {
  let json: unknown;
  try {
    json = JSON.parse(decoder.decode(metadata));
  } catch {
    return;
  }
  if (!object(json) || !object(json.animation)) return;
  const { width, height, frames } = json.animation;
  const side = Math.min(sheetWidth, sheetHeight);
  const w = width ?? (height === undefined ? side : sheetWidth);
  const h = height ?? (width === undefined ? side : sheetHeight);
  if (
    typeof w !== "number" ||
    !Number.isInteger(w) ||
    w <= 0 ||
    sheetWidth % w ||
    typeof h !== "number" ||
    !Number.isInteger(h) ||
    h <= 0 ||
    sheetHeight % h
  )
    return;
  const columns = sheetWidth / w;
  const first: unknown = Array.isArray(frames) ? frames[0] : undefined;
  const index = object(first) ? first.index : (first ?? 0);
  if (
    typeof index !== "number" ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= columns * (sheetHeight / h)
  )
    return;
  return { x: (index % columns) * w, y: Math.floor(index / columns) * h, width: w, height: h };
}

function texture(bytes: Uint8Array, metadata?: Uint8Array): TextureSource | undefined {
  if (bytes.length < 45) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(8) !== 13 ||
    view.getUint32(12) !== 0x49484452
  )
    return;
  const width = view.getUint32(16),
    height = view.getUint32(20);
  if (!width || !height || width > 4096 || height > 16384 || width * height > 4194304) return;
  return {
    blob: new Blob([bytes.slice()], { type: "image/png" }),
    frame: metadata && firstFrame(metadata, width, height),
  };
}

const asset =
  /^assets\/([a-z0-9_.-]+)\/(?:(items|models)\/([a-z0-9_./-]+)\.json|textures\/([a-z0-9_./-]+)\.png(?:\.mcmeta)?)$/;
const invalidZip = "Couldn’t read this ZIP. Choose an unencrypted Java resource pack.";
class PackError extends Error {}

// Java 26.1.2 uses resource format 84.0. Later matching overlays win, independent
// of the order in which files were written to the ZIP.
function applies(entry: Record<string, unknown>) {
  const { min_format, max_format, formats } = entry;
  if (min_format !== undefined && max_format !== undefined) {
    const [low, minor = 0] = Array.isArray(min_format) ? min_format : [min_format];
    const high = Array.isArray(max_format) ? max_format[0] : max_format;
    return (
      typeof low === "number" &&
      typeof high === "number" &&
      (low < 84 || (low === 84 && minor === 0)) &&
      high >= 84
    );
  }
  if (Array.isArray(formats)) {
    const [min, max] = formats;
    return typeof min === "number" && typeof max === "number" && min <= 84 && max >= 84;
  }
  if (object(formats)) {
    const { min_inclusive: min, max_inclusive: max } = formats;
    return typeof min === "number" && typeof max === "number" && min <= 84 && max >= 84;
  }
  return formats === 84;
}

function overlays(meta?: Uint8Array) {
  const priority = new Map([["", 0]]);
  if (!meta) return priority;
  let json: unknown;
  try {
    json = JSON.parse(decoder.decode(meta));
  } catch {
    throw new PackError("Couldn’t read pack.mcmeta. Check the resource pack metadata.");
  }
  if (object(json) && object(json.overlays) && Array.isArray(json.overlays.entries)) {
    for (const [index, entry] of json.overlays.entries.entries()) {
      if (
        object(entry) &&
        typeof entry.directory === "string" &&
        /^[a-z0-9._-]+$/.test(entry.directory) &&
        applies(entry)
      )
        priority.set(entry.directory, index + 1);
    }
  }
  return priority;
}

function extract(bytes: Uint8Array) {
  if (bytes.length > maxPackBytes) throw new PackError("Choose a resource pack ZIP up to 128 MiB.");
  let count = 0,
    total = 0,
    jsonSize = 0,
    metadataSize = 0;
  const roots = new Set<string>();
  const seen = new Set<string>();
  try {
    // Find a single pack root before inflating any assets. Accept one wrapper folder.
    const metadata = unzipSync(bytes, {
      filter({ name, size, originalSize }) {
        if (++count > 50000) throw new PackError("The ZIP contains more than 50,000 entries.");
        if (name.startsWith("__MACOSX/") || name.length > 600 || /^(?:\.\.?|)\//.test(name))
          return false;
        const root = /^([^/\\]+\/)?(?:assets\/|pack\.mcmeta$)/.exec(name);
        if (!root) return false;
        roots.add(root[1] ?? "");
        if (name !== (root[1] ?? "") + "pack.mcmeta") return false;
        metadataSize += Math.max(size, originalSize);
        if (metadataSize > MiB) throw new PackError("Pack metadata exceeds 1 MiB.");
        return true;
      },
    });
    if (!roots.size) throw new PackError("No assets folder found. Choose a Java resource pack ZIP.");
    if (!roots.has("") && roots.size > 1)
      throw new PackError("Choose a ZIP containing just one resource pack.");
    const prefix = roots.has("") ? "" : [...roots][0];
    const priority = overlays(metadata[prefix + "pack.mcmeta"]);
    const selected = new Map<string, { name: string; rank: number }>();
    const files = unzipSync(bytes, {
      filter({ name, originalSize, size, compression }) {
        if (!name.startsWith(prefix) || name.length > 600) return false;
        const path = name.slice(prefix.length);
        const folder = path.startsWith("assets/") ? "" : path.split("/", 1)[0];
        const rank = priority.get(folder);
        const relative = folder ? path.slice(folder.length + 1) : path;
        if (rank === undefined || !asset.test(relative)) return false;
        if (name.split("/").some((part) => !part || part === "." || part === "..")) return false;
        if (seen.has(name)) throw new PackError("Duplicate pack entry “" + name + "”.");
        seen.add(name);
        // Check before fflate allocates the output buffer, including stored files.
        if (!Number.isSafeInteger(originalSize) || (!compression && size !== originalSize))
          throw new PackError(invalidZip);
        total += originalSize;
        if (name.endsWith(".json") || name.endsWith(".mcmeta")) jsonSize += originalSize;
        if (originalSize > 16 * MiB || total > maxPackBytes || jsonSize > 24 * MiB)
          throw new PackError(
            "Pack is too large. Keep assets under 128 MiB, JSON under 24 MiB and each file under 16 MiB.",
          );
        if ((selected.get(relative)?.rank ?? -1) > rank) return false;
        selected.set(relative, { name, rank });
        return true;
      },
    });
    return new Map([...selected].map(([path, { name }]) => [path, files[name]]));
  } catch (error) {
    if (error instanceof PackError) throw error;
    throw new PackError(invalidZip);
  }
}

export function readPack(bytes: Uint8Array): ResourcePack {
  const files = extract(bytes);
  let faces = 0;
  const pack: ResourcePack = {
    items: new Map(),
    models: new Map(),
    textures: new Map(),
    variants: new Map(),
    skipped: 0,
  };
  for (const [path, bytes] of files) {
    if (path.endsWith(".mcmeta")) continue;
    const match = asset.exec(path);
    if (!match) continue;
    const [, namespace, section, file, png] = match;
    const key = namespace + ":" + (file || png);
    if (png) {
      const image = texture(bytes, files.get(path + ".mcmeta"));
      if (image) pack.textures.set(key, image);
      else pack.skipped++;
      continue;
    }
    let json: unknown;
    try {
      json = JSON.parse(decoder.decode(bytes));
    } catch {
      pack.skipped++;
      continue;
    }
    if (!object(json)) {
      pack.skipped++;
    } else if (section === "models") {
      const model = readModel(json);
      if (!model) {
        pack.skipped++;
        continue;
      }
      // Compact element JSON expands into vertex arrays that also cross the worker boundary.
      faces += model.geometry?.length ?? 0;
      if (faces > 150000)
        throw new PackError("This pack exceeds the preview limit of 150,000 model faces.");
      pack.models.set(key, model);
    } else if (object(json.model) && key.length <= 256) {
      const values = new Set<number>();
      pack.items.set(key, definition(json.model, values));
      if (values.size)
        pack.variants.set(
          key,
          [...values].sort((a, b) => a - b),
        );
    } else pack.skipped++;
  }
  let usable = pack.items.size > 0;
  for (const material of sheet.names) {
    const key = "minecraft:" + material;
    const model = "minecraft:item/" + material;
    const legacy = pack.models.get(model);
    if (legacy || pack.textures.has(model)) usable = true;
    if (legacy?.overrides.length && !pack.items.has(key)) {
      const values = legacy.overrides
        .map((o) => Math.ceil(o.threshold))
        .filter((n) => n > 0 && n <= 2147483647);
      pack.variants.set(
        key,
        [...new Set(values)].sort((a, b) => a - b),
      );
    }
  }
  if (!usable) throw new PackError("No item definitions or vanilla item overrides found in this pack.");
  return pack;
}
