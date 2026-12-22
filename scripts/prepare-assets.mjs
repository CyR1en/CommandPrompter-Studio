// Extract the UI resources for the Java client paired with CommandPrompter 3.4, and
// draw item icons from the newest client, which has every item of the older versions.
// Keep both the upstream archives and generated preview resources out of Git.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { PNG } from "pngjs";
import opentype from "opentype.js";
import sharp from "sharp";
import wawoff2 from "wawoff2";
import { makeAtlas } from "./items.mjs";

const clients = {
  "26.1.2": {
    object: "4e618f09a0c649dde3fdf829df443ce0b8831e65",
    sha256: "b1b3158572666445eff01e82fad8c7de2e4953db6d354f311730d77a8359d0b0",
  },
  "26.4.1": {
    object: "c51ee711a01fe08367403248f57ab6be85b372ac",
    sha256: "32a48281531d930e37901a7dda4bfa945f4ad92cbd3bd00308bfcc63a52809a1",
  },
};
const folder = "public/minecraft/";
mkdirSync(".cache", { recursive: true });
mkdirSync(folder, { recursive: true });
mkdirSync("src/generated", { recursive: true });

async function readClient(version) {
  const file = ".cache/" + version + ".jar";
  if (existsSync(file)) return readFileSync(file);
  console.log("Preparing Java " + version + " preview resources…");
  const url = "https://piston-data.mojang.com/v1/objects/" + clients[version].object + "/client.jar";
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error("Client download failed: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}

const root = "assets/minecraft/";
async function openClient(version, pattern) {
  const file = ".cache/" + version + ".jar";
  const bytes = await readClient(version);
  if (createHash("sha256").update(bytes).digest("hex") !== clients[version].sha256) {
    throw new Error("Unexpected Java Edition client checksum. Remove " + file + " and try again.");
  }
  if (!existsSync(file)) writeFileSync(file, bytes);
  const resources = unzipSync(bytes, {
    filter: ({ name }) => name.startsWith(root) && pattern.test(name.slice(root.length)),
  });
  const json = (key) => {
    const buffer = resources[root + key + ".json"];
    if (buffer) return JSON.parse(strFromU8(buffer));
  };
  const png = (key) => {
    const buffer = resources[root + "textures/" + key + ".png"];
    if (buffer) return PNG.sync.read(Buffer.from(buffer));
  };
  return { resources, json, png };
}

const { resources, json, png } = await openClient(
  "26.1.2",
  /^(textures\/(gui|font)\/.*\.png|(items\/.*|font\/include\/default)\.json)$/,
);

const textures = {
  "gui/container/": ["anvil", "generic_54"],
  "gui/sprites/container/anvil/": ["text_field"],
  "gui/sprites/widget/": [
    "button",
    "button_highlighted",
    "slider",
    "slider_handle",
    "slider_handle_highlighted",
  ],
  "gui/sprites/hud/": [
    "hotbar",
    "hotbar_selection",
    "experience_bar_background",
    "experience_bar_progress",
    "crosshair",
    "food_full",
    "food_empty",
    "heart/container",
    "heart/full",
  ],
};
for (const [dir, names] of Object.entries(textures)) {
  for (const name of names) {
    const data = resources[root + "textures/" + dir + name + ".png"];
    writeFileSync(folder + name.replace("/", "-") + ".png", data);
  }
}

// Preserve the bitmap grid, advance widths and baseline in real, selectable
// web text, including the native editable controls in the preview.
async function makeFont() {
  const unit = 128;
  const glyphs = [
    new opentype.Glyph({ name: ".notdef", advanceWidth: 6 * unit, path: new opentype.Path() }),
    new opentype.Glyph({
      name: "space",
      unicode: 32,
      advanceWidth: 4 * unit,
      path: new opentype.Path(),
    }),
  ];
  const seen = new Set([0, 32]);
  for (const provider of json("font/include/default").providers) {
    if (provider.type !== "bitmap") continue;
    const image = png(provider.file.slice("minecraft:".length, -4));
    const h = image.height / provider.chars.length;
    const w = image.width / [...provider.chars[0]].length;
    const pixel = ((provider.height ?? 8) / h) * unit;
    for (const [row, chars] of provider.chars.entries()) {
      for (const [column, ch] of [...chars].entries()) {
        const unicode = ch.codePointAt(0);
        if (seen.has(unicode)) continue;
        const path = new opentype.Path();
        let end = 0;
        for (let y = 0; y < h; y++) {
          const offset = (row * h + y) * image.width + column * w;
          const isSet = (x) => x < w && image.data[4 * (offset + x) + 3] > 0;
          for (let x = 0; x < w;) {
            if (!isSet(x)) {
              x++;
              continue;
            }
            const x0 = x * pixel;
            while (isSet(x)) x++;
            end = Math.max(end, x);
            const top = provider.ascent * unit - y * pixel;
            path.moveTo(x0, top);
            path.lineTo(x * pixel, top);
            path.lineTo(x * pixel, top - pixel);
            path.lineTo(x0, top - pixel);
            path.close();
          }
        }
        if (!end) continue;
        seen.add(unicode);
        glyphs.push(
          new opentype.Glyph({
            name: "u" + unicode.toString(16),
            unicode,
            advanceWidth: Math.round((end * pixel) / unit + 1) * unit,
            path,
          }),
        );
      }
    }
  }
  const font = new opentype.Font({
    familyName: "Studio Preview",
    styleName: "Regular",
    copyright: "Minecraft Java Edition font textures © Mojang AB",
    unitsPerEm: 8 * unit,
    ascender: 7 * unit,
    descender: -unit,
    glyphs,
    createdTimestamp: 1735689600,
  });
  writeFileSync(folder + "glyphs.woff2", await wawoff2.compress(new Uint8Array(font.toArrayBuffer())));
}

const client = await openClient(
  "26.4.1",
  /^((items|models)\/.*\.json|textures\/(item|block|entity|colormap|misc|gui\/signs)\/.*\.png(\.mcmeta)?)$/,
);
for (const [name, data] of Object.entries(client.resources)) {
  const wood = /\/gui\/signs\/([a-z_]+)\.png$/.exec(name)?.[1];
  if (wood) writeFileSync(folder + "sign-" + wood + ".png", data);
}
// Hold animated textures on the first frame they play.
function still(key) {
  const strip = client.png(key);
  const metadata = client.resources[root + "textures/" + key + ".png.mcmeta"];
  const { animation } = metadata ? JSON.parse(strFromU8(metadata)) : {};
  if (!strip || !animation) return strip;
  const side = Math.min(strip.width, strip.height);
  const { width = side, height = side, frames: [first] = [0] } = animation;
  const index = first.index ?? first;
  const columns = strip.width / width;
  const frame = new PNG({ width, height });
  const x = (index % columns) * width,
    y = Math.floor(index / columns) * height;
  PNG.bitblt(strip, frame, x, y, width, height, 0, 0);
  return frame;
}
const itemsIn = (files) =>
  Object.keys(files)
    .map((path) => /^items\/(.+)\.json$/.exec(path.slice(root.length))?.[1])
    .filter((name) => name && name !== "air")
    .sort();
const items = itemsIn(client.resources);
// The picker labels items that older servers don't have.
const releases = parse(readFileSync("fixtures/item-releases.yml", "utf8"));
const since = Object.fromEntries(
  Object.entries(releases).flatMap(([release, names]) => names.map((name) => [name, release])),
);
const original = new Set(itemsIn(resources));
const mislabeled = items.filter((name) => original.has(name) === name in since);
if (mislabeled.length) throw new Error("Update fixtures/item-releases.yml for " + mislabeled.join(", "));
const atlas = makeAtlas(items, client.json, still);
const { width, height, data } = atlas.image;
// Vite adds a content hash to the atlas's URL, so a cached image always matches the index.
// It encodes on another thread while this one draws the font.
await Promise.all([
  sharp(data, { raw: { width, height, channels: 4 } })
    .webp({ lossless: true, effort: 3 })
    .toFile("src/generated/items.webp"),
  makeFont(),
]);
writeFileSync("src/generated/items.json", JSON.stringify({ ...atlas.index, since }));
// Keep the landing page independent of the full preview atlas.
for (const name of ["writable_book", "spyglass", "command_block"]) {
  const { columns, names } = atlas.index;
  const size = width / columns;
  const i = names.indexOf(name);
  const icon = new PNG({ width: size, height: size });
  PNG.bitblt(atlas.image, icon, (i % columns) * size, Math.floor(i / columns) * size, size, size, 0, 0);
  writeFileSync(folder + name + ".png", PNG.sync.write(icon));
}
const { categories } = parse(readFileSync("fixtures/item-catalogs.yml", "utf8"));
writeFileSync("src/generated/catalog.json", JSON.stringify(categories));
console.log("Ready · " + items.length + " materials");
