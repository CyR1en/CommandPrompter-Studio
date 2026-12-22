import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { readPack } from "../src/pack/readPack";
import { resolveIcon, type ResourcePack } from "../src/pack/models";
import { facesOf, rasterize, spriteTransform } from "../src/pack/geometry";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
const model = (model: string) => ({ type: "minecraft:model", model });
const icon = model("test:item/tick");
const apple = model("minecraft:item/apple");
const paper = model("item/paper");

function zip(files: Record<string, unknown>, root = "") {
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, data]) => [
        root + "assets/" + path,
        data instanceof Uint8Array ? data : strToU8(JSON.stringify(data)),
      ]),
    ),
  );
}

function appearance(pack: ResourcePack, name: string, custom_model_data = 0, item_model?: string) {
  return resolveIcon(pack, { name, item_model, custom_model_data });
}

function atlas(name: string) {
  return { kind: "layers", layers: [{ kind: "atlas", name }] };
}

test("namespaced items, GUI selects, composite icons, inherited aliases and stacked textures", () => {
  const pack = readPack(
    zip(
      {
        "test/items/ui/tick.json": {
          model: {
            type: "select",
            property: "minecraft:display_context",
            cases: [{ when: ["gui", "fixed"], model: { type: "composite", models: [icon, apple] } }],
            fallback: paper,
          },
        },
        "test/models/item/tick.json": {
          parent: "test:item/base",
          textures: { front: "test:item/tick" },
        },
        "test/models/item/base.json": {
          parent: "item/generated",
          textures: { front: "test:item/no", layer0: "#front", layer1: { sprite: "test:item/shine" } },
        },
        "test/textures/item/tick.png": png,
        "test/textures/item/shine.png": png,
        "test/sounds/ignore.ogg": png,
        "test/textures/../ignored.png": png,
      },
      "My pack/",
    ),
  );
  assert.equal(pack.textures.size, 2);
  assert.deepEqual(appearance(pack, "PAPER", 92, "test:ui/tick"), {
    kind: "layers",
    layers: [
      { kind: "texture", image: pack.textures.get("test:item/tick") },
      { kind: "texture", image: pack.textures.get("test:item/shine") },
      { kind: "atlas", name: "apple" },
    ],
  });
  assert.equal(appearance(pack, "paper", 0, "test:item/tick").kind, "fallback");
  assert.deepEqual(appearance(pack, "paper", 0, "diamond"), atlas("diamond"));
  assert.deepEqual(appearance(pack, "head_alex"), atlas("head_alex"));
});

test("custom model data uses sorted inclusive thresholds on the selected definition only", () => {
  const rule = {
    type: "minecraft:range_dispatch",
    property: "custom_model_data",
    scale: 2,
    entries: [
      { threshold: 10, model: apple },
      { threshold: 4, model: model("item/diamond") },
    ],
    fallback: paper,
  };
  const pack = readPack(
    zip({
      "minecraft/items/paper.json": { model: rule },
      "minecraft/items/arrow.json": { model: { ...rule, index: 1 } },
      "minecraft/items/brick.json": {
        model: { ...rule, scale: 0.1, entries: [{ threshold: 0.3, model: apple }] },
      },
      "test/items/ui/choice.json": { model: { ...rule, scale: 1 } },
      "minecraft/items/book.json": {
        model: {
          type: "condition",
          property: "has_component",
          component: "custom_model_data",
          on_false: paper,
          on_true: apple,
        },
      },
      "minecraft/models/item/paper.json": {
        parent: "item/generated",
        textures: { layer0: "item/paper" },
        overrides: [{ predicate: { custom_model_data: 1 }, model: "item/diamond" }],
      },
    }),
  );
  assert.deepEqual(pack.variants.get("minecraft:paper"), [2, 5]);
  assert.deepEqual(appearance(pack, "PAPER", 1), atlas("paper"));
  assert.deepEqual(appearance(pack, "minecraft:paper", 2), atlas("diamond"));
  assert.deepEqual(appearance(pack, "paper", 4), atlas("diamond"));
  assert.deepEqual(appearance(pack, "paper", 5), atlas("apple"));
  assert.deepEqual(appearance(pack, "paper", 5, "test:ui/choice"), atlas("diamond"));
  assert.deepEqual(appearance(pack, "arrow", 5), atlas("paper"));
  assert.deepEqual(pack.variants.get("minecraft:brick"), [3]);
  assert.deepEqual(appearance(pack, "brick", 3), atlas("apple"));
  assert.deepEqual(appearance(pack, "book", 0), atlas("paper"));
  assert.deepEqual(appearance(pack, "book", 1), atlas("apple"));
  assert.equal(appearance(pack, "paper", 5, "test:missing").kind, "fallback");
});

test("generated layers inherit the same GUI scale and translation as their parent", () => {
  const pack = readPack(
    zip({
      "test/items/shift.json": { model: icon },
      "test/models/item/tick.json": { parent: "test:item/base", textures: { layer1: "item/apple" } },
      "test/models/item/base.json": {
        parent: "item/generated",
        textures: { layer0: "test:item/tick" },
        display: { gui: { translation: [2, 3, 0], scale: [0.5, 0.75, 1] } },
      },
      "test/textures/item/tick.png": png,
    }),
  );
  const output = appearance(pack, "PAPER", 0, "test:shift");
  assert.ok(output.kind === "layers" && output.layers.length === 2);
  for (const layer of output.layers) {
    assert.ok(layer.kind !== "geometry" && layer.gui);
    assert.equal(spriteTransform(layer.gui, 32), "matrix(0.5,0,0,0.75,4,-6)");
  }
});

test("texture framing requires animation metadata and respects frame order and bounds", () => {
  const sheet = Buffer.from(png);
  sheet.writeUInt32BE(16, 16);
  sheet.writeUInt32BE(32, 20);
  const frame = (metadata?: unknown) => {
    const path = "minecraft/textures/item/paper.png";
    const pack = readPack(
      zip({
        [path]: sheet,
        ...(metadata ? { [path + ".mcmeta"]: metadata } : {}),
      }),
    );
    return pack.textures.get("minecraft:item/paper")!.frame;
  };
  assert.equal(frame(), undefined);
  assert.equal(frame({ texture: { blur: true } }), undefined);
  assert.deepEqual(frame({ animation: {} }), { x: 0, y: 0, width: 16, height: 16 });
  assert.deepEqual(frame({ animation: { width: 8, height: 16, frames: [3, 0] } }), {
    x: 8,
    y: 16,
    width: 8,
    height: 16,
  });
  assert.deepEqual(frame({ animation: { height: 8, frames: [{ index: 3 }] } }), {
    x: 0,
    y: 24,
    width: 16,
    height: 8,
  });
  assert.deepEqual(frame({ animation: { width: 8, frames: [1] } }), {
    x: 8,
    y: 0,
    width: 8,
    height: 32,
  });
  assert.deepEqual(frame({ animation: { frames: [] } }), { x: 0, y: 0, width: 16, height: 16 });
  assert.equal(frame({ animation: { frames: [2] } }), undefined);
  assert.equal(frame({ animation: { width: 0 } }), undefined);
  assert.equal(frame({ animation: { height: 7 } }), undefined);
});

test("cuboids respect face rotation, depth, transparent pixels and inherited texture overrides", () => {
  const pack = readPack(
    zip({
      "test/items/shape.json": { model: icon },
      "test/models/item/tick.json": { parent: "test:item/base", textures: { front: "test:item/tick" } },
      "test/models/item/base.json": {
        textures: { front: "test:item/missing", back: "test:item/back" },
        elements: [
          {
            from: [4, 4, 8],
            to: [12, 12, 16],
            shade: false,
            faces: { south: { texture: "#front", rotation: 90, uv: [0, 0, 16, 16] } },
          },
          { from: [0, 0, 0], to: [16, 16, 1], shade: false, faces: { south: { texture: "back" } } },
        ],
      },
      "test/textures/item/tick.png": png,
      "test/textures/item/back.png": png,
    }),
  );
  const output = appearance(pack, "PAPER", 0, "test:shape");
  assert.ok(output.kind === "layers" && output.layers[0].kind === "geometry");
  const { geometry } = output.layers[0];
  assert.equal(geometry.images.get("#front"), pack.textures.get("test:item/tick"));
  const front = { width: 2, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]) };
  const back = { width: 1, height: 1, data: new Uint8ClampedArray([0, 255, 0, 255]) };
  const rendered = rasterize(
    geometry.faces,
    geometry.gui,
    new Map([
      ["#front", front],
      ["back", back],
    ]),
  );
  function pixel(x: number, y: number) {
    const index = 4 * (64 * y + x);
    return [...rendered.slice(index, index + 4)];
  }
  assert.deepEqual(pixel(22, 24), [255, 0, 0, 255]);
  assert.deepEqual(pixel(42, 24), [255, 0, 0, 255]);
  assert.deepEqual(pixel(22, 40), [0, 255, 0, 255]);
  assert.deepEqual(pixel(12, 24), [0, 255, 0, 255]);
});

test("3D models inherit the light their parents ask for", () => {
  const cube = {
    elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { south: { texture: "#all" } } }],
    textures: { all: "test:item/tick" },
  };
  const names = ["plain", "sprite", "front", "child", "back"];
  const pack = readPack(
    zip({
      ...Object.fromEntries(
        names.map((name) => ["test/items/" + name + ".json", { model: model("test:item/" + name) }]),
      ),
      "test/models/item/plain.json": { ...cube, parent: "block/block" },
      "test/models/item/sprite.json": { ...cube, parent: "item/generated" },
      "test/models/item/front.json": { ...cube, gui_light: "front" },
      "test/models/item/child.json": { parent: "test:item/front" },
      "test/models/item/back.json": { parent: "test:item/front", gui_light: "side" },
      "test/textures/item/tick.png": png,
    }),
  );
  const light = (name: string) => {
    const icon = appearance(pack, "PAPER", 0, "test:" + name);
    assert.ok(icon.kind === "layers" && icon.layers[0].kind === "geometry", name);
    return icon.layers[0].geometry.light ?? "side";
  };
  assert.deepEqual(names.map(light), ["side", "front", "front", "front", "side"]);
});

test("translucent faces blend by pixel depth over an opaque base or a transparent background", () => {
  const face = (texture: string, z: number) =>
    facesOf([{ from: [0, 0, 0], to: [16, 16, z], shade: false, faces: { south: { texture } } }])![0];
  const solid = (...channels: number[]) => ({
    width: 1,
    height: 1,
    data: new Uint8ClampedArray(channels),
  });
  const images = new Map([
    ["red", solid(255, 0, 0, 128)],
    ["blue", solid(0, 0, 255, 128)],
    ["green", solid(0, 255, 0, 255)],
  ]);
  const front = face("red", 12);
  const middle = face("blue", 8);
  const base = face("green", 4);
  const hidden = face("red", 1);
  const pixel = (...faces: (typeof front)[]) => [...rasterize(faces, undefined, images).slice(0, 4)];
  assert.deepEqual(pixel(front, base), [128, 127, 0, 255]);
  assert.deepEqual(pixel(base, front), [128, 127, 0, 255]);
  assert.deepEqual(pixel(front, hidden, base, middle), [128, 63, 64, 255]);
  assert.deepEqual(pixel(middle, base, hidden, front), [128, 63, 64, 255]);
  assert.deepEqual(pixel(front, middle), [170, 0, 85, 192]);
  assert.deepEqual(pixel(middle), [0, 0, 255, 128]);
  const decal = face("blue", 4);
  assert.deepEqual(pixel(decal, base), [0, 255, 0, 255]);
  assert.deepEqual(pixel(base, decal), [0, 127, 128, 255]);
  assert.deepEqual(pixel(front, decal, base), [128, 127, 0, 255]);
  assert.deepEqual(pixel(decal, base, decal), [0, 127, 128, 255]);
  const sloped = face("red", 12);
  sloped.plane[1][2] = 4;
  const crossing = rasterize([sloped, middle], undefined, images);
  assert.deepEqual([...crossing.slice(0, 4)], [170, 0, 85, 192]);
  assert.deepEqual([...crossing.slice(63 * 4, 64 * 4)], [85, 0, 170, 192]);
});

test("legacy overrides use the last applicable custom model data predicate in file order", () => {
  const pack = readPack(
    zip({
      "minecraft/models/item/feather.json": {
        parent: "item/generated",
        textures: { layer0: "item/feather" },
        overrides: [
          { predicate: { custom_model_data: 33 }, model: "item/diamond" },
          { predicate: { custom_model_data: 10 }, model: "item/apple" },
          { predicate: { custom_model_data: 22, damaged: 1 }, model: "item/iron_ingot" },
        ],
      },
      "minecraft/textures/item/paper.png": png,
    }),
  );
  assert.deepEqual(pack.variants.get("minecraft:feather"), [10, 33]);
  assert.deepEqual(appearance(pack, "FEATHER", 9), atlas("feather"));
  assert.deepEqual(appearance(pack, "FEATHER", 33), atlas("apple"));
  assert.deepEqual(appearance(pack, "PAPER"), {
    kind: "layers",
    layers: [{ kind: "texture", image: pack.textures.get("minecraft:item/paper") }],
  });
});

test("missing, cyclic and unsupported references have a safe fallback while other items work", () => {
  const pack = readPack(
    zip({
      "test/items/cycle.json": { model: icon },
      "test/models/item/tick.json": { parent: "test:item/tick" },
      "test/items/alias.json": { model: model("test:item/alias") },
      "test/models/item/alias.json": { textures: { layer0: "#other", other: "#layer0" } },
      "test/items/missing.json": { model: model("test:item/missing") },
      "test/models/item/missing.json": { textures: { layer0: "test:item/bad" } },
      "test/textures/item/bad.png": strToU8("<svg />"),
      "test/items/unsupported.json": { model: { type: "invented:model", model: "https://example.com" } },
      "test/items/broken.json": strToU8("{"),
      "test/items/hidden.json": { model: { type: "empty" } },
      "test/items/ok.json": { model: apple },
    }),
  );
  for (const key of ["cycle", "alias", "missing", "unsupported", "broken"]) {
    assert.equal(appearance(pack, "PAPER", 0, "test:" + key).kind, "fallback");
  }
  assert.equal(pack.skipped, 2);
  assert.deepEqual(appearance(pack, "paper", 0, "test:hidden"), { kind: "layers", layers: [] });
  assert.deepEqual(appearance(pack, "paper", 0, "test:ok"), atlas("apple"));
  assert.deepEqual(
    resolveIcon(undefined, { name: "paper", item_model: "minecraft:apple" }),
    atlas("apple"),
  );
  assert.equal(resolveIcon(undefined, { name: "paper", custom_model_data: 42 }).kind, "fallback");
});

test("reject unreadable ZIPs, missing packs, unrelated assets and oversized entries before inflation", () => {
  assert.throws(() => readPack(strToU8("not a zip")), /ZIP/);
  assert.throws(() => readPack(zipSync({ "test.txt": png })), /assets folder/);
  assert.throws(() => readPack(zipSync({ "pack.mcmeta": strToU8("{") })), /pack.mcmeta/);
  assert.throws(
    () =>
      readPack(
        zipSync({
          "one/assets/test/items/key.json": strToU8("{}"),
          "two/assets/test/items/key.json": strToU8("{}"),
        }),
      ),
    /just one resource pack/,
  );
  assert.throws(() => readPack(zip({ "test/sounds/test.ogg": png })), /No item/);
  assert.throws(() => readPack(zip({ "test/items/only.json": strToU8("{") })), /No item/);
  assert.throws(
    () => readPack(zip({ "test/items/huge.json": new Uint8Array(16 * 1024 * 1024 + 1) })),
    /too large/,
  );
});

test("skip oversized image dimensions and texture lists without losing valid variants", () => {
  const oversized = Buffer.from(png);
  oversized.writeUInt32BE(32768, 16);
  const pack = readPack(
    zip({
      "test/items/valid.json": { model: apple },
      "test/items/bad.json": { model: icon },
      "test/models/item/tick.json": {
        textures: Object.fromEntries(
          Array.from({ length: 513 }, (_, n) => ["layer" + n, "test:item/huge"]),
        ),
      },
      "test/textures/item/huge.png": oversized,
    }),
  );
  assert.equal(pack.skipped, 2);
  assert.equal(pack.textures.size, 0);
  assert.deepEqual(appearance(pack, "PAPER", 0, "test:valid"), atlas("apple"));
  assert.equal(appearance(pack, "PAPER", 0, "test:bad").kind, "fallback");
});

test("overlays apply in metadata order to the target Java version, even in a wrapped ZIP", () => {
  const file = "assets/test/items/ui/check.json";
  const item = (model: unknown) => strToU8(JSON.stringify({ model }));
  const metadata = {
    overlays: {
      entries: [
        { directory: "older", formats: [45, 84] },
        { directory: "current", min_format: [84, 0], max_format: 84 },
        { directory: "future", min_format: [84, 1], max_format: [90, 0] },
      ],
    },
  };
  const pack = readPack(
    zipSync({
      "server/pack.mcmeta": strToU8(JSON.stringify(metadata)),
      ["server/current/" + file]: item(apple),
      ["server/older/" + file]: item(model("item/diamond")),
      ["server/future/" + file]: item(model("item/emerald")),
      ["server/" + file]: item(paper),
    }),
  );
  assert.deepEqual(appearance(pack, "paper", 0, "test:ui/check"), atlas("apple"));
});
