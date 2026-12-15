// Extract the UI resources for the Java client paired with CommandPrompter 3.4.
// Keep both the upstream archive and generated preview resources out of Git.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { PNG } from "pngjs";
import opentype from "opentype.js";
import sharp from "sharp";
import wawoff2 from "wawoff2";
import { makeAtlas } from "./items.mjs";

const file = ".cache/26.1.2.jar";
const url =
  "https://piston-data.mojang.com/v1/objects/4e618f09a0c649dde3fdf829df443ce0b8831e65/client.jar";
const expected = "b1b3158572666445eff01e82fad8c7de2e4953db6d354f311730d77a8359d0b0";
const folder = "public/minecraft/";
mkdirSync(".cache", { recursive: true });
mkdirSync(folder, { recursive: true });
mkdirSync("src/generated", { recursive: true });

async function readClient() {
  if (existsSync(file)) return readFileSync(file);
  console.log("Preparing Java 26.1.2 preview resources…");
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error("Client download failed: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}

const bytes = await readClient();
if (createHash("sha256").update(bytes).digest("hex") !== expected) {
  throw new Error("Unexpected Java Edition client checksum. Remove " + file + " and try again.");
}
if (!existsSync(file)) writeFileSync(file, bytes);

const root = "assets/minecraft/";
const resources = unzipSync(bytes, {
  filter: ({ name }) =>
    /^assets\/minecraft\/(textures\/(gui|item|block|entity|font)\/.*\.png|(items\/.*|models\/.*|font\/include\/default)\.json)$/.test(
      name,
    ),
});
const json = (key) => {
  const buffer = resources[root + key + ".json"];
  if (buffer) return JSON.parse(strFromU8(buffer));
};
const png = (key) => {
  const buffer = resources[root + "textures/" + key + ".png"];
  if (buffer) return PNG.sync.read(Buffer.from(buffer));
};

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
  "entity/signs/": Object.keys(resources).flatMap((name) => {
    const wood = name.match(/^assets\/minecraft\/textures\/entity\/signs\/([a-z_]+)\.png$/)?.[1];
    return wood ? [wood] : [];
  }),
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
await makeFont();

const items = Object.keys(resources)
  .filter((path) => path.startsWith(root + "items/") && path.endsWith(".json"))
  .map((path) => path.slice((root + "items/").length, -5))
  .filter((name) => name !== "air")
  .sort();
const atlas = makeAtlas(items, json, png);
const { width, height, data } = atlas.image;
await sharp(data, { raw: { width, height, channels: 4 } })
  .webp({ lossless: true, effort: 5 })
  .toFile(folder + "items.webp");
writeFileSync("src/generated/items.json", JSON.stringify(atlas.index));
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
console.log("Ready · " + items.length + " materials, " + atlas.fallbacks.length + " missing icons");
if (process.env.DEBUG_ASSETS) console.log(atlas.fallbacks);
