import type { AnvilButton } from "../model";
import sheet from "../generated/items.json";
import { materialKey } from "../templates";
import {
  blockDisplay,
  cubeFaces,
  type Face,
  type Geometry,
  type GuiLight,
  type TextureSource,
  type Transform,
} from "./geometry";

export const maxPackBytes = 128 * 1024 * 1024;
export type ModelSettings = Partial<Pick<AnvilButton, "item_model" | "custom_model_data">>;
export type PreviewItem = ModelSettings & { name: string };

export type Definition =
  | { kind: "model"; id: string }
  | { kind: "composite"; parts: Definition[] }
  | {
      kind: "range";
      scale: number;
      entries: { threshold: number; model: Definition }[];
      fallback: Definition;
    }
  | { kind: "has-data"; present: Definition; absent: Definition }
  | { kind: "empty" }
  | { kind: "unsupported" };

export type Model = {
  parent?: string;
  textures: Map<string, string>;
  geometry?: Face[];
  gui?: Transform;
  light?: GuiLight;
  overrides: { threshold: number; model: string }[];
};

export type ResourcePack = {
  items: Map<string, Definition>;
  models: Map<string, Model>;
  textures: Map<string, TextureSource>;
  variants: Map<string, number[]>;
  skipped: number;
};

export type Layer =
  | { kind: "atlas"; name: string; gui?: Transform }
  | { kind: "texture"; image: TextureSource; gui?: Transform }
  | { kind: "geometry"; model: Model; geometry: Geometry };
export type Icon = { kind: "layers"; layers: Layer[] } | { kind: "fallback"; reason: string };

const vanilla = new Set(sheet.names);
const generated = new Set([
  "minecraft:item/generated",
  "minecraft:builtin/generated",
  "minecraft:item/handheld",
  "minecraft:item/handheld_rod",
]);

export function itemKey({ name, item_model }: PreviewItem) {
  if (item_model) return item_model.includes(":") ? item_model : "minecraft:" + item_model;
  return "minecraft:" + (name.startsWith("head_") ? "player_head" : materialKey(name));
}

function choose(rule: Definition, data: number): Definition {
  if (rule.kind === "has-data") return choose(data === 0 ? rule.absent : rule.present, data);
  if (rule.kind !== "range") return rule;
  // Paper writes the integer as the first float. Java compares scaled floats inclusively.
  const value = Math.fround(Math.fround(data) * rule.scale);
  let lo = 0,
    hi = rule.entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rule.entries[mid].threshold <= value) lo = mid + 1;
    else hi = mid;
  }
  return choose(lo ? rule.entries[lo - 1].model : rule.fallback, data);
}

function atlasItem(id: string) {
  const name = /^minecraft:(?:item|block)\/(.+)$/.exec(id)?.[1];
  return name && vanilla.has(name) ? name : undefined;
}

function layersFor(pack: ResourcePack, id: string, layers: Layer[]): string | undefined {
  // Descendants override parent variables, even when a parent refers to them via #aliases.
  const textures = new Map<string, string>();
  let faces: Face[] | undefined, gui: Transform | undefined, light: GuiLight | undefined;
  let current: string | undefined = id;
  for (let n = 0; current; n++) {
    if (n === 24) return "Model parent chain is too long or circular.";
    const model = pack.models.get(current);
    if (!model) {
      if (generated.has(current)) {
        light ??= "front";
        break;
      }
      const cube = cubeFaces(current);
      if (cube || current === "minecraft:block/block") {
        faces ??= cube;
        gui ??= blockDisplay;
        break;
      }
      if (!atlasItem(current)) return "Missing model " + current + ".";
      if (!textures.has("layer0")) textures.set("layer0", current);
      break;
    }
    faces ??= model.geometry;
    gui ??= model.gui;
    light ??= model.light;
    for (const [key, value] of model.textures) {
      if (!textures.has(key)) textures.set(key, value);
    }
    current = model.parent;
  }
  function reference(key: string | undefined) {
    for (let n = 0; n < 24 && key?.startsWith("#"); n++) key = textures.get(key.slice(1));
    if (key && !key.startsWith("#")) return key.includes(":") ? key : "minecraft:" + key;
  }
  if (layers.length >= 32) return "This item has too many layers.";
  if (faces) {
    const model = pack.models.get(id);
    if (!model || !faces.length) return "Unsupported geometry in " + id + ".";
    const images = new Map<string, TextureSource>();
    for (const { texture } of faces) {
      if (images.has(texture)) continue;
      // Faces can use a bare texture slot as well as the usual #slot form.
      const key = reference(textures.has(texture) ? "#" + texture : texture);
      const image = key && pack.textures.get(key);
      if (!image) return "Missing texture " + (key ?? texture) + " for " + id + ".";
      if (images.size >= 16) return "Too many textures in " + id + ".";
      images.set(texture, image);
    }
    layers.push({ kind: "geometry", model, geometry: { faces, gui, light, images } });
    return;
  }
  if (!textures.has("layer0")) return "No inventory texture for " + id + ".";
  const transform = gui ? { gui } : {};
  for (let index = 0; index < 5; index++) {
    if (!textures.has("layer" + index)) break;
    const key = reference("#layer" + index);
    if (!key) return "Missing or circular texture reference in " + id + ".";
    if (layers.length >= 32) return "This item has too many texture layers.";
    const image = pack.textures.get(key);
    if (image) layers.push({ kind: "texture", image, ...transform });
    else {
      const name = atlasItem(key);
      if (!name) return "Missing texture " + key + ".";
      layers.push({ kind: "atlas", name, ...transform });
    }
  }
}

function render(
  pack: ResourcePack,
  node: Definition,
  data: number,
  layers: Layer[],
): string | undefined {
  const selected = choose(node, data);
  switch (selected.kind) {
    case "model":
      return layersFor(pack, selected.id, layers);
    case "composite":
      for (const part of selected.parts) {
        const problem = render(pack, part, data, layers);
        if (problem) return problem;
      }
      return;
    case "empty":
      return;
    default:
      return "This model uses a rule Studio can’t preview.";
  }
}

// The component selects an item definition. A model under models/item is not itself
// an item_model key. Older packs attach numeric overrides to the material's model.
export function resolveIcon(pack: ResourcePack | undefined, item: PreviewItem): Icon {
  const key = itemKey(item);
  const data = item.custom_model_data ?? 0;
  const name = key.startsWith("minecraft:") ? key.slice("minecraft:".length) : "";
  const base = name && vanilla.has(name) ? name : undefined;
  const layers: Layer[] = [];
  let reason: string | undefined;
  const definition = pack?.items.get(key);
  if (pack && definition) {
    reason = render(pack, definition, data, layers);
  } else if (base) {
    const model = "minecraft:item/" + base;
    const legacy = pack?.models.get(model);
    if (pack && (legacy || pack.textures.has(model))) {
      const match = legacy?.overrides.findLast((o) => Math.fround(data) >= o.threshold);
      reason = layersFor(pack, match?.model ?? model, layers);
    } else if (data && !item.item_model) {
      reason = pack
        ? "No model data for " + key + " in this pack."
        : "Import a resource pack to preview model data.";
    } else {
      layers.push({
        kind: "atlas",
        name: base === "player_head" && item.name.startsWith("head_") ? item.name : base,
      });
    }
  } else {
    reason = pack
      ? "Item model " + key + " is missing from this pack."
      : "Import a resource pack to preview this model.";
  }
  return reason ? { kind: "fallback", reason } : { kind: "layers", layers };
}
