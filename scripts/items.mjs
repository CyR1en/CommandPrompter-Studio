import { PNG } from "pngjs";
import { display, facesOf, rasterize, size as tile, transform } from "../src/pack/geometry.ts";
import { compose, entityFaces, identity, placeFace, transformation } from "./entity-models.mjs";

const columns = 40;
const players = ["steve", "alex", "ari", "efe", "kai", "makena", "noor", "sunny", "zuri"];
const path = (value) => value.replace(/^minecraft:/, "");
// Items that shimmer without being enchanted.
const glinting = new Set([
  "debug_stick",
  "enchanted_book",
  "enchanted_golden_apple",
  "end_crystal",
  "experience_bottle",
  "nether_star",
  "written_book",
]);

// Follow an item definition the way the client does for a new stack in an inventory
// slot. It has no optional components, isn't in use and every measurement reads zero.
function resolve(node, outer = identity) {
  const place = compose(outer, transformation(node.transformation));
  switch (path(node.type)) {
    case "model":
      return [{ model: path(node.model), tints: node.tints ?? [], place }];
    case "special":
      return [{ model: path(node.base), entity: node.model, tints: [], place }];
    case "composite":
      return node.models.flatMap((part) => resolve(part, place));
    case "condition":
      return resolve(node.on_false, place);
    case "range_dispatch": {
      const reached = node.entries.filter(({ threshold }) => threshold <= 0);
      reached.sort((a, b) => a.threshold - b.threshold);
      return resolve(reached.at(-1)?.model ?? node.fallback, place);
    }
    case "select": {
      // Clocks only keep time in the Overworld.
      const value = { display_context: "gui", context_dimension: "minecraft:overworld" }[
        path(node.property)
      ];
      const match = node.cases.find(({ when }) => value && [when].flat().includes(value));
      return resolve(match?.model ?? node.fallback, place);
    }
  }
  throw new Error("Unknown item model type " + node.type);
}

function inherit(name, json) {
  const model = { textures: {} };
  while (name !== "builtin/generated") {
    const source = json("models/" + name);
    if (!source) throw new Error("Missing model " + name);
    model.textures = { ...source.textures, ...model.textures };
    model.elements ??= source.elements;
    model.gui ??= display(source.display);
    model.light ??= source.gui_light;
    if (!source.parent) return model;
    name = path(source.parent);
  }
  model.light ??= "front";
  model.generated = !model.elements;
  return model;
}

// Extruded sprites always face the player in a slot, so just the front is visible.
function spriteFaces(textures) {
  const names = ["layer0", "layer1", "layer2", "layer3", "layer4"];
  const end = names.findIndex((name) => !textures[name]);
  return names.slice(0, end === -1 ? undefined : end).map((name, tint) => ({
    plane: [
      [0, 16, 8.5],
      [16, 16, 8.5],
      [0, 0, 8.5],
    ],
    normal: [0, 0, 1],
    texture: "#" + name,
    uv: [0, 0, 16, 16],
    turns: 0,
    shade: true,
    tint,
  }));
}

// Brighten a flat icon with one frame of the scrolling glint at its default strength.
// A sprite covers a quarter of the smoothed, slightly turned pattern.
function addGlint(pixels, { width, height, data }) {
  const strength = 0.75,
    scroll = 0.75;
  const cos = Math.cos(Math.PI / 18) / 4,
    sin = Math.sin(Math.PI / 18) / 4;
  const texel = (x, y, channel) =>
    data[4 * ((((y % height) + height) % height) * width + (((x % width) + width) % width)) + channel];
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const s = (((i / 4) % tile) + 0.5) / tile,
      t = (Math.floor(i / 4 / tile) + 0.5) / tile;
    const u = (s * cos - t * sin + scroll) * width - 0.5,
      v = (s * sin + t * cos) * height - 0.5;
    const x = Math.floor(u),
      y = Math.floor(v);
    for (let c = 0; c < 3; c++) {
      const top = texel(x, y, c) * (x + 1 - u) + texel(x + 1, y, c) * (u - x);
      const bottom = texel(x, y + 1, c) * (x + 1 - u) + texel(x + 1, y + 1, c) * (u - x);
      const light = (strength * (top * (y + 1 - v) + bottom * (v - y))) / 255;
      pixels[i + c] += 255 * light * light;
    }
  }
}

export function makeAtlas(items, json, png) {
  const cache = new Map();
  function texture(name, color = 0xffffff) {
    const key = name + " " + color;
    if (!cache.has(key)) {
      const { width, height, data } = png(name) ?? {};
      if (!data) throw new Error("Missing texture " + name);
      const channels = [(color >> 16) & 255, (color >> 8) & 255, color & 255, 255];
      cache.set(key, { width, height, data: data.map((v, i) => (v * channels[i % 4]) / 255) });
    }
    return { key, image: cache.get(key) };
  }
  function tint(source) {
    switch (path(source.type)) {
      case "constant":
        return source.value & 0xffffff;
      case "dye":
      case "potion":
      case "firework":
        return source.default & 0xffffff;
      case "grass": {
        const { temperature, downfall } = source;
        const { width, data } = png("colormap/grass");
        const x = Math.trunc((1 - temperature) * 255),
          y = Math.trunc((1 - downfall * temperature) * 255);
        return data.readUIntBE(4 * (y * width + x), 3);
      }
    }
    throw new Error("Unknown item tint " + source.type);
  }

  function draw(definition) {
    const images = new Map();
    let light;
    const faces = resolve(definition).flatMap(({ model: name, entity, tints, place }) => {
      const model = inherit(name, json);
      light ??= model.light ?? "side";
      const { rotation, scale, translation } = model.gui ?? display({ gui: {} });
      const target = translation.map((v) => v + 8);
      const slot = compose(transform([8, 8, 8], rotation, scale, target), place);
      function resource(key) {
        for (let n = 0; n < 24; n++) {
          key = model.textures[key.replace(/^#/, "")] ?? key;
          key = key.sprite ?? key;
          if (!key.startsWith("#")) return path(key);
        }
        throw new Error("Unresolved texture " + key + " in " + name);
      }
      const source = entity
        ? entityFaces(entity)
        : model.generated
          ? spriteFaces(model.textures)
          : facesOf(model.elements ?? []);
      if (!source?.length) throw new Error("No geometry in " + name);
      return source.map((face) => {
        const color = face.color ?? (tints[face.tint] && tint(tints[face.tint]));
        const { key, image } = texture(entity ? face.texture : resource(face.texture), color);
        images.set(key, image);
        return { ...placeFace(slot, face), texture: key };
      });
    });
    return rasterize(faces, undefined, images, light);
  }

  const names = [...items, ...players.map((name) => "head_" + name)];
  const rows = Math.ceil(names.length / columns);
  const image = new PNG({ width: columns * tile, height: rows * tile });
  for (const [i, name] of names.entries()) {
    const { model } = json("items/" + (name.startsWith("head_") ? "player_head" : name));
    if (name.startsWith("head_"))
      model.model = { ...model.model, texture: "entity/player/wide/" + name.slice(5) };
    let pixels;
    try {
      pixels = draw(model);
      if (glinting.has(name)) addGlint(pixels, texture("misc/enchanted_glint_item").image);
    } catch (cause) {
      throw new Error("Couldn’t draw " + name + ".", { cause });
    }
    if (!pixels.some((value, index) => index % 4 === 3 && value)) throw new Error(name + " is blank.");
    const icon = Object.assign(new PNG({ width: tile, height: tile }), { data: Buffer.from(pixels) });
    PNG.bitblt(icon, image, 0, 0, tile, tile, (i % columns) * tile, Math.floor(i / columns) * tile);
  }
  return { image, index: { names, columns, rows } };
}
