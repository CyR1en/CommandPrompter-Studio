import { PNG } from "pngjs";

const tile = 32,
  columns = 40;
const path = (value) => value?.replace(/^minecraft:/, "");

// Select the inventory model for items with several possible states.
function resolveModel(node) {
  if (!node) return;
  switch (node.type) {
    case "minecraft:model":
      return path(node.model);
    case "minecraft:special":
      return path(node.base);
    case "minecraft:condition":
      return resolveModel(node.on_false);
    case "minecraft:range_dispatch":
      return resolveModel(node.fallback ?? node.entries?.[0]?.model);
    case "minecraft:composite":
      return resolveModel(node.models[0]);
    case "minecraft:select": {
      const gui = node.cases.find((c) => [c.when].flat().includes("gui"));
      return resolveModel(gui?.model ?? node.fallback ?? node.cases[0]?.model);
    }
  }
}

function flatten(name, json) {
  let model = {};
  for (let n = 0; name && n < 16; n++) {
    const parent = json("models/" + name);
    if (!parent) break;
    model = { ...parent, ...model, textures: { ...parent.textures, ...model.textures } };
    name = path(parent.parent);
  }
  return model;
}

function drawLayer(icon, texture, tint = [255, 255, 255]) {
  for (let y = 0; y < tile; y++) {
    for (let x = 0; x < tile; x++) {
      const i =
        4 *
        (Math.floor((y * texture.width) / tile) * texture.width +
          Math.floor((x * texture.width) / tile));
      if (!texture.data[i + 3]) continue;
      const dest = 4 * (y * tile + x);
      for (let c = 0; c < 3; c++) icon.data[dest + c] = (texture.data[i + c] * tint[c]) / 255;
      icon.data[dest + 3] = texture.data[i + 3];
    }
  }
}

// GUI projection for block icons. Rasterize the top and two visible faces of
// each cuboid. Special entity renderers and animated models use a still icon.
function drawBlock(icon, elements, texture) {
  const depth = new Float32Array(tile * tile).fill(-Infinity);
  const scale = (tile / 16) * 0.625,
    k = Math.SQRT1_2 * scale;
  function project(x, y, z) {
    return [
      16 + (x - z) * k,
      16 + (x + z - 16) * k * 0.5 - (y - 8) * scale * Math.sqrt(0.75),
      x + z + y * Math.sqrt(2 / 3),
    ];
  }
  function face(def, start, right, bottom, brightness, uv) {
    if (!def) return;
    const source = texture(def.texture);
    if (!source) return;
    const [u, v, u2, v2] = def.uv ?? uv;
    const [x0, y0, z0] = start;
    const [dx1, dy1, dz1] = right.map((p, i) => p - start[i]);
    const [dx2, dy2, dz2] = bottom.map((p, i) => p - start[i]);
    const det = dx1 * dy2 - dx2 * dy1;
    if (!det) return;
    for (let y = 0; y < tile; y++) {
      for (let x = 0; x < tile; x++) {
        const px = x + 0.5 - x0,
          py = y + 0.5 - y0;
        const s = (px * dy2 - py * dx2) / det,
          t = (py * dx1 - px * dy1) / det;
        if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
        const z = z0 + s * dz1 + t * dz2,
          idx = y * tile + x;
        if (depth[idx] > z) continue;
        const tx = Math.floor(((u + s * (u2 - u)) * source.width) / 16) % source.width;
        const ty = Math.floor(((v + t * (v2 - v)) * source.width) / 16) % source.height;
        const src = 4 * (ty * source.width + tx);
        if (!source.data[src + 3]) continue;
        depth[idx] = z;
        for (let c = 0; c < 3; c++)
          icon.data[4 * idx + c] = Math.min(255, source.data[src + c] * brightness);
        icon.data[4 * idx + 3] = source.data[src + 3];
      }
    }
  }
  for (const e of elements) {
    const [x, y, z] = e.from,
      [x2, y2, z2] = e.to;
    const a = project(x, y2, z),
      b = project(x2, y2, z),
      c = project(x, y2, z2),
      d = project(x2, y2, z2);
    face(e.faces.up, a, b, c, 1, [x, z, x2, z2]);
    face(e.faces.south, c, d, project(x, y, z2), 0.82, [x, 16 - y2, x2, 16 - y]);
    face(e.faces.east, d, b, project(x2, y, z2), 0.63, [16 - z2, 16 - y2, 16 - z, 16 - y]);
  }
}

export function makeAtlas(items, json, png) {
  const heads = ["steve", "alex", "ari", "efe", "kai", "makena", "noor", "sunny", "zuri"];
  const names = [...items, ...heads.map((s) => "head_" + s)];
  const rows = Math.ceil(names.length / columns);
  const image = new PNG({ width: columns * tile, height: rows * tile });
  const cached = new Map(),
    fallbacks = [];
  function texture(file) {
    if (!file) return;
    if (!cached.has(file)) cached.set(file, png(file));
    return cached.get(file);
  }
  for (const [i, name] of names.entries()) {
    const icon = new PNG({ width: tile, height: tile });
    const model = flatten(resolveModel(json("items/" + name)?.model), json);
    const tex = (key) => {
      for (let n = 0; typeof key === "string" && key.startsWith("#") && n < 12; n++)
        key = model.textures?.[key.slice(1)];
      return texture(path(key?.sprite ?? key));
    };
    if (name.startsWith("head_") || name === "player_head") {
      const skin = texture("entity/player/wide/" + (name === "player_head" ? "steve" : name.slice(5)));
      const crop = new PNG({ width: 8, height: 8 });
      PNG.bitblt(skin, crop, 8, 8, 8, 8, 0, 0);
      drawLayer(icon, crop);
      PNG.bitblt(skin, crop, 40, 8, 8, 8, 0, 0);
      drawLayer(icon, crop);
    } else if (tex("#layer0")) {
      for (let layer = 0; layer < 4; layer++) {
        const resource = tex("#layer" + layer);
        if (resource)
          drawLayer(
            icon,
            resource,
            layer === 0 && name.startsWith("leather_") ? [160, 101, 64] : undefined,
          );
      }
    } else if (model.elements) {
      drawBlock(icon, model.elements, tex);
    }
    if (!icon.data.some((c, idx) => idx % 4 === 3 && c)) {
      const alt = texture("item/" + name) ?? texture("block/" + name) ?? tex("#particle");
      if (alt) drawLayer(icon, alt);
      else {
        fallbacks.push(name);
        drawLayer(icon, texture("item/structure_void"));
      }
    }
    PNG.bitblt(icon, image, 0, 0, tile, tile, (i % columns) * tile, Math.floor(i / columns) * tile);
  }
  return { image, index: { names, columns, rows, fallbacks }, fallbacks };
}
