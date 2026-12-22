import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { before, test } from "node:test";
import sharp from "sharp";
import sheet from "../src/generated/items.json";
import { signs } from "../src/config/validation";
import { facesOf, rasterize, size } from "../src/pack/geometry";

const icons = new Map<string, Buffer>();
before(async () => {
  const { data, info } = await sharp("src/generated/items.webp")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [sheet.columns * size, sheet.rows * size]);
  for (const [i, name] of sheet.names.entries()) {
    const left = (i % sheet.columns) * size,
      top = Math.floor(i / sheet.columns) * size;
    const rows = Array.from({ length: size }, (_, y) => {
      const start = 4 * ((top + y) * info.width + left);
      return data.subarray(start, start + 4 * size);
    });
    const icon = Buffer.concat(rows);
    // Colors under fully transparent pixels are up to the encoder.
    for (let p = 0; p < icon.length; p += 4) if (!icon[p + 3]) icon.fill(0, p, p + 4);
    icons.set(name, icon);
  }
});
function color(name: string, x: number, y: number) {
  const p = 4 * (y * size + x);
  return [...icons.get(name)!.subarray(p, p + 4)];
}
test("every item has its own icon, except for blocks that look the same in the game", () => {
  assert.equal(icons.size, sheet.names.length);
  const twins = new Map([
    ["petrified_oak_slab", "oak_slab"],
    ["head_steve", "player_head"],
    ["waxed_copper_block", "copper_block"],
  ]);
  const seen = new Map<string, string>();
  for (const [name, icon] of icons) {
    assert.ok(
      icon.some((v, i) => i % 4 === 3 && v),
      name + " is blank",
    );
    const twin = twins.get(name) ?? name.replace(/^(waxed|infested)_/, "");
    if (twin !== name) assert.ok(icon.equals(icons.get(twin)!), name + " should match " + twin);
    else {
      const key = icon.toString("latin1");
      assert.equal(seen.get(key), undefined, name + " looks like " + seen.get(key));
      seen.set(key, name);
    }
  }
});

test("the catalog covers the items added by each release", () => {
  for (const name of ["shield", "copper_golem_statue", "sulfur_cube_bucket", "poplar_sign", "icicle"])
    assert.ok(icons.has(name), name);
  assert.ok(!icons.has("air"));
});

test("items newer than the oldest supported release name the one that added them", () => {
  const since = new Map(Object.entries(sheet.since));
  assert.deepEqual(new Set(since.values()), new Set(["26.2", "26.3", "26.4"]));
  assert.equal(since.get("sulfur_cube_bucket"), "26.2");
  assert.equal(since.get("poplar_sign"), "26.3");
  assert.equal(since.get("icicle"), "26.4");
  for (const name of ["paper", "shield", "copper_golem_statue"]) assert.ok(!since.has(name), name);
  for (const name of since.keys()) assert.ok(icons.has(name), name);
});

test("chests, beds, banners and heads use their entity models", () => {
  // Bounds of the quads that the 26.4.1 client submits for an inventory slot, at 4 pixels a unit.
  const bounds = {
    chest: [7.25, 6.64, 56.75, 61.69],
    red_bed: [6.5, 7.24, 61.84, 61.69],
    white_banner: [18.17, 2.55, 46.47, 60.67],
    player_head: [7.96, 7.11, 56.04, 60.6],
    dragon_head: [6.18, 5.02, 62.18, 63.86],
    conduit: [15.03, 13.12, 48.97, 50.88],
    decorated_pot: [8.24, 0.65, 55.76, 60.51],
  };
  for (const [name, expected] of Object.entries(bounds)) {
    const icon = icons.get(name)!;
    const xs = [],
      ys = [];
    for (let p = 0; p < size * size; p++) {
      if (!icon[4 * p + 3]) continue;
      xs.push(p % size);
      ys.push(Math.floor(p / size));
    }
    const drawn = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1];
    assert.ok(
      drawn.every((v, i) => Math.abs(v - expected[i]) < 2),
      name + " fills " + drawn,
    );
  }
});

test("faces are lit from the client's inventory lights", () => {
  // White concrete is a plain cube, so its three faces show the light on their own.
  const [top, left, right] = [
    color("white_concrete", 32, 14),
    color("white_concrete", 18, 38),
    color("white_concrete", 46, 38),
  ];
  assert.ok(top[0] > left[0] && left[0] > right[0], [top, left, right].join(" / "));
  const turned = (angle: number) =>
    facesOf([
      {
        from: [0, 0, 8],
        to: [16, 16, 8],
        rotation: { origin: [8, 8, 8], axis: "y", angle },
        faces: { north: { texture: "#t" }, south: { texture: "#t" } },
      },
    ])!.map(({ normal }) => normal);
  assert.deepEqual(turned(44), turned(45));
  assert.deepEqual(turned(-45), turned(45));
  assert.notDeepEqual(turned(46), turned(45));
  const face = facesOf([{ from: [0, 0, 0], to: [16, 16, 8], faces: { south: { texture: "t" } } }])!;
  const images = new Map([
    ["t", { width: 1, height: 1, data: new Uint8ClampedArray([200, 200, 200, 255]) }],
  ]);
  const shade = (light?: "front" | "side") => rasterize(face, undefined, images, light)[0];
  assert.equal(shade("front"), 200);
  assert.equal(shade("side"), shade());
  assert.ok(shade("side") < 120);
});

test("items that shimmer by default don't look like their plain versions", () => {
  const purple = (name: string) => {
    let sum = 0;
    const icon = icons.get(name)!;
    for (let p = 0; p < icon.length; p += 4) sum += icon[p + 2] - icon[p + 1];
    return sum;
  };
  assert.ok(purple("enchanted_golden_apple") > purple("golden_apple"));
  const plain = icons.get("golden_apple")!;
  assert.ok(icons.get("enchanted_golden_apple")!.every((v, i) => v >= plain[i]));
});

test("every sign material has a board for the sign editor", async () => {
  assert.ok(signs.includes("poplar_sign") && signs.includes("poplar_hanging_sign"));
  for (const sign of signs) {
    const file = "public/minecraft/sign-" + sign.replace(/(?:_hanging)?_sign$/, "") + ".png";
    assert.ok(existsSync(file), file);
    const { width, height } = await sharp(file).metadata();
    assert.deepEqual([width, height], [24, 26], file);
  }
});
