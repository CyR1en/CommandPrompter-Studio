import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import sharp from "sharp";
import { parseDocument } from "yaml";
import { templates } from "../src/templates";

const button = (page: Page | Locator, name: string) => page.getByRole("button", { name, exact: true });
const field = (page: Page | Locator, name: string) => page.getByLabel(name, { exact: true });
const packInput = (page: Page) => field(page, "Resource pack ZIP");
const json = (value: unknown) => strToU8(JSON.stringify(value));
const model = (model: string) => ({ type: "minecraft:model", model });
const tick = model("test:item/tick");
const green = [17, 202, 74],
  blue = [12, 64, 235];

async function solidTexture(color: number[]) {
  const [r, g, b] = color;
  return sharp({
    create: { width: 16, height: 16, channels: 4, background: { r, g, b, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

async function testPack(name = "sample.zip", color = green, extra?: Record<string, Uint8Array>) {
  const texture = await solidTexture(color);
  const buffer = Buffer.from(
    zipSync({
      "pack.mcmeta": json({ pack: { min_format: 84, max_format: 84, description: "Example pack" } }),
      "assets/test/textures/item/tick.png": texture,
      "assets/test/models/item/tick.json": json({
        parent: "minecraft:item/generated",
        textures: { layer0: "test:item/tick" },
      }),
      "assets/test/items/ui/accept.json": json({ model: tick }),
      "assets/test/items/ui/block.json": json({ model: model("test:item/block") }),
      "assets/test/models/item/block.json": json({
        parent: "minecraft:block/cube_all",
        textures: { all: "test:item/tick" },
      }),
      "assets/minecraft/items/diamond_sword.json": json({
        model: {
          type: "minecraft:range_dispatch",
          property: "minecraft:custom_model_data",
          entries: [
            { threshold: 42, model: tick },
            { threshold: 43, model: model("item/diamond_sword") },
          ],
          fallback: model("item/diamond_sword"),
        },
      }),
      "assets/minecraft/models/item/feather.json": json({
        parent: "minecraft:item/generated",
        textures: { layer0: "minecraft:item/feather" },
        overrides: [
          { predicate: { custom_model_data: 42 }, model: "item/apple" },
          { predicate: { custom_model_data: 55 }, model: "test:item/tick" },
        ],
      }),
      "assets/test/items/ui/missing.json": json({ model: model("test:item/missing") }),
      ...extra,
    }),
  );
  return { name, mimeType: "application/zip", buffer };
}

async function expectColor(slot: Locator, color: number[]) {
  const image = slot.locator("img");
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("naturalWidth", 16);
  const { data: pixels, info } = await sharp(await image.screenshot({ animations: "disabled" }))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const center = info.channels * (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2));
  expect([...pixels.subarray(center, center + 3)]).toEqual(color);
}

async function openPack(page: Page, extra?: Record<string, Uint8Array>) {
  await button(page, "Preview settings").click();
  await packInput(page).setInputFiles(await testPack("sample.zip", green, extra));
  await expect(page.locator(".pack-name")).toContainText("sample.zip");
  await page.keyboard.press("Escape");
}

async function download(page: Page, path: string) {
  await button(page, "Export").click();
  const pending = page.waitForEvent("download");
  await button(page, "Download file").click();
  await (await pending).saveAs(path);
  const text = readFileSync(path, "utf8");
  expect(text).not.toMatch(/blob:|\.zip|base64|test:item\/tick/);
  return text;
}

const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (e) => list.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") list.push(m.text());
  });
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await expect(field(page, "Sample anvil answer")).toBeVisible();
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

test("the downloadable sample ZIP works on the starter anvil by number and by name", async ({
  page,
}, info) => {
  await button(page, "Resource pack").click();
  const pending = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download the sample ZIP" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("studio-demo.zip");
  const path = info.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  await packInput(page).setInputFiles(path);
  await expect(page.locator(".pack-name")).toContainText("studio-demo.zip");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Input item/ }).click();
  const icon = button(page, "Excalibur").locator("img");
  for (const [index, name] of ["accept", "cancel", "block"].entries()) {
    await field(page, "Item model").fill("");
    await field(page, "Model data").fill(String(42 + index));
    await expect(icon).toHaveJSProperty("naturalWidth", name === "block" ? 64 : 16);
    const numbered = await icon.screenshot({ animations: "disabled" });
    await field(page, "Model data").fill("0");
    await expect(icon).toHaveCount(0);
    await field(page, "Item model").fill("example:ui/" + name);
    await expect(icon).toHaveJSProperty("naturalWidth", name === "block" ? 64 : 16);
    expect(await icon.screenshot({ animations: "disabled" })).toEqual(numbered);
  }
});

test("a local ZIP previews numeric and named items, never changes the export on its own and survives full screen", async ({
  page,
}, info) => {
  const stored = () => page.evaluate(() => localStorage.getItem("cmdp.studio.v1"));
  const original = await stored();
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || request.resourceType() === "fetch") requests.push(request.url());
  });
  const input = button(page, "Excalibur");
  await openPack(page);
  expect(await stored()).toBe(original);
  await expect(input.locator("img")).toHaveCount(0);
  await page.getByRole("button", { name: /Input item/ }).click();
  await button(page, "Browse model data").click();
  await button(page, "42").click();
  await expect(field(page, "Model data")).toHaveValue("42");
  await expectColor(input, green);
  await field(page, "Model data").fill("43");
  await expect(input.locator("img")).toHaveCount(0);
  await button(page, "Browse item models").click();
  await field(page, "Find an item model").fill("accept");
  await button(page, "test:ui/accept").click();
  await expect(field(page, "Item model")).toHaveValue("test:ui/accept");
  await expectColor(input, green);
  await button(page, "Test prompt").click();
  await expectColor(page.getByRole("dialog").getByRole("button", { name: "Excalibur" }), green);
  await field(page, "Sample anvil answer").fill("Sapphire");
  await button(page, "Paper").click();
  await expect(page.locator(".sample-result").getByRole("status")).toContainText("Sapphire");
  await button(page, "Exit full screen").click();
  await button(page, "Preview settings").click();
  await packInput(page).setInputFiles({
    name: "bad.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("hello"),
  });
  await expect(page.getByRole("alert")).toContainText("ZIP");
  await expect(page.locator(".pack-name")).toContainText("sample.zip");
  await packInput(page).setInputFiles(await testPack("other.zip", blue));
  await expect(page.locator(".pack-name")).toContainText("other.zip");
  await page.keyboard.press("Escape");
  await expectColor(input, blue);
  await expect(field(page, "Sample anvil answer")).toHaveValue("Sapphire");
  const text = await download(page, info.outputPath("presets.json"));
  const anvil = JSON.parse(text).prompts.find((p: { id: string }) => p.id === "rename_item");
  expect(anvil.left_button).toEqual({
    ...templates.anvil.left_button,
    custom_model_data: 43,
    item_model: "test:ui/accept",
  });
  expect(requests).toEqual([]);
  await button(page, "Preview settings").click();
  await button(page, "Remove resource pack").click();
  await expect(button(page, "Import resource pack")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input.locator("img")).toHaveCount(0);
  await expect(field(page, "Item model")).toHaveValue("test:ui/accept");
  await expect(page.getByText(/Import a resource pack to preview this model/)).toBeVisible();
});

test("a model data choice can switch material and clear a named model in one undoable edit", async ({
  page,
}) => {
  await button(page, "Resource pack").click();
  await packInput(page).setInputFiles(await testPack());
  await expect(page.locator(".pack-name")).toContainText("4 variants");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Input item/ }).click();
  await field(page, "Item model").fill("test:ui/accept");
  await button(page, "Browse model data").click();
  await expect(button(page, "42 Use minecraft:diamond_sword")).toBeVisible();
  await expect(button(page, "42 Use minecraft:feather")).toBeVisible();
  await field(page, "Find model data").fill("feather 55");
  await field(page, "Find model data").press("Enter");
  await expect(button(page, "Material")).toContainText("Feather");
  await expect(field(page, "Model data")).toHaveValue("55");
  await expect(field(page, "Item model")).toHaveValue("");
  await expectColor(button(page, "Excalibur"), green);
  await button(page, "Undo").click();
  await expect(button(page, "Material")).toContainText("Diamond Sword");
  await expect(field(page, "Model data")).toHaveValue("0");
  await expect(field(page, "Item model")).toHaveValue("test:ui/accept");
});

test("a pack follows a preset import through navigation and dialog items without changing the answers", async ({
  page,
}) => {
  await openPack(page);
  const dialog = {
    ...templates.dialog,
    base: { body: [{ type: "item", amount: 3, material: "PAPER", item_model: "test:ui/accept" }] },
  };
  await button(page, "Import").click();
  await field(page, "Paste JSON").fill(JSON.stringify({ prompts: [templates.player_ui, dialog] }));
  await button(page, "Replace library").click();
  await page.getByRole("button", { name: /Previous Button/ }).click();
  await button(page, "Browse model data").click();
  await button(page, "55").click();
  await expectColor(page.locator(".mc-slot").filter({ has: page.locator("img") }), green);
  await button(page, "Alex").click();
  await expect(page.locator(".sample-result").getByRole("status")).toContainText("Alex");
  await button(page, "Select create_warp").click();
  await expectColor(page.locator(".mc-dialog-body .mc-stack"), green);
  await expect(page.locator(".mc-dialog-body .mc-count")).toHaveText("3");
  await page.reload();
  await expect(page.locator(".mc-dialog-body .mc-stack img")).toHaveCount(0);
  await button(page, "Preview settings").click();
  await expect(button(page, "Import resource pack")).toBeVisible();
});

test("YAML models and preset overrides share the pack while keeping their own item settings", async ({
  page,
}, info) => {
  await button(page, "Configuration").click();
  await button(page, "Anvil").click();
  await button(page, "Resource pack").click();
  await packInput(page).setInputFiles(await testPack());
  await expect(page.locator(".pack-name")).toContainText("sample.zip");
  await page.keyboard.press("Escape");
  const preview = page.locator(".config-viewer");
  await button(page, "Input item material").click();
  await button(page.locator(".materials"), "Feather").click();
  await button(page.getByRole("region", { name: "Input item" }), "Browse model data").click();
  await expect(button(page, "43")).toHaveCount(0);
  await button(page, "55").click();
  await expect(field(page, "Input item custom model data")).toHaveValue("55");
  await expectColor(button(preview, "Enter a name"), green);
  await field(page, "Input item item model").fill("test:ui/accept");
  await expectColor(button(preview, "Enter a name"), green);
  await page
    .getByRole("region", { name: "Result item" })
    .getByRole("button", { name: "Browse item models" })
    .click();
  await button(page, "test:ui/accept").click();
  await expectColor(button(preview, "Paper"), green);
  await button(page, "Presets").click();
  await expectColor(button(page, "Paper"), green);
  await expect(button(page, "Excalibur").locator("img")).toHaveCount(0);
  await page.getByRole("button", { name: /Input item/ }).click();
  await field(page, "Item model").fill("test:ui/missing");
  await expect(page.getByText(/Missing model test:item\/missing/)).toBeVisible();
  await expect(button(page, "Excalibur").locator("img")).toHaveCount(0);
  await field(page, "Item model").fill("test:ui/accept");
  await expectColor(button(page, "Excalibur"), green);
  await button(page, "Configuration").click();
  await button(page, "Confirmation").click();
  await field(page, "Confirm item item model").fill("test:ui/accept");
  await expectColor(button(preview, "Confirm"), green);
  const yaml = parseDocument(await download(page, info.outputPath("prompt-config.yml")));
  expect(yaml.getIn(["AnvilGUI", "Item", "Material"])).toBe("FEATHER");
  expect(yaml.getIn(["AnvilGUI", "Item", "Custom-Model-Data"])).toBe(55);
  expect(yaml.getIn(["AnvilGUI", "ResultItem", "Item-Model"])).toBe("test:ui/accept");
  expect(yaml.getIn(["ConfirmationUI", "GUI", "Confirm-Item", "Item-Model"])).toBe("test:ui/accept");
  await button(page, "Presets").click();
  await button(page, "Select confirm_trade").click();
  await expectColor(button(page, "Accept"), green);
  await button(page, "Accept").click();
  await expect(page.locator(".sample-result").getByRole("status")).toContainText("Confirmed");
});

test("a narrow screen can load a pack from the editor and browse icons", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.getByRole("button", { name: /Input item/ }).click();
  await button(page, "Browse item models").click();
  await packInput(page).setInputFiles(await testPack());
  const popup = page.locator(".pack-popup");
  await expect(popup).toContainText("sample.zip");
  expect(await popup.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, "test:ui/accept").click();
  await expectColor(button(page, "Excalibur"), green);
  await button(page, "Preview settings").click();
  const settings = page.locator(".scene-options");
  expect(await settings.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, "Remove resource pack").click();
  await expect(button(page, "Import resource pack")).toBeVisible();
});

test("dropping a ZIP updates repeated filler slots and shares their texture until removal", async ({
  page,
}) => {
  await button(page, "Configuration").click();
  await button(page, "Confirmation").click();
  await field(page, "Filler model").fill("test:ui/accept");
  await button(page, "Resource pack").click();
  const sample = await testPack();
  await page.locator(".pack-controls").evaluate(
    (area, bytes) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(
        new File([new Uint8Array(bytes)], "dropped.zip", { type: "application/zip" }),
      );
      area.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
    },
    [...sample.buffer],
  );
  await expect(page.locator(".pack-name")).toContainText("dropped.zip");
  const panes = page.locator(".config-viewer .mc-slot img");
  await expect(panes).toHaveCount(24);
  await expect(panes.first()).toHaveJSProperty("naturalWidth", 16);
  expect(
    await panes.evaluateAll((images) => new Set(images.map((img) => img.getAttribute("src"))).size),
  ).toBe(1);
  await page.keyboard.press("Escape");
  const renderWorkers = () =>
    page.workers().filter((worker) => worker.url().includes("render.worker")).length;
  expect(renderWorkers()).toBe(0);
  await field(page, "Filler model").fill("test:ui/block");
  await expect(panes.first()).toHaveJSProperty("naturalWidth", 64);
  await expect.poll(renderWorkers).toBe(1);
  await expect(panes).toHaveCount(24);
  expect(
    await panes.evaluateAll((images) => new Set(images.map((img) => img.getAttribute("src"))).size),
  ).toBe(1);
  await button(page, "Resource pack").click();
  await button(page, "Remove resource pack").click();
  await expect(panes).toHaveCount(0);
  await expect.poll(renderWorkers).toBe(0);
  await expect(field(page, "Filler model")).toHaveValue("test:ui/block");
});

test("a stalled thumbnail times out without losing the current results or rendering obsolete ones", async ({
  page,
}) => {
  await page.clock.install();
  const files: Record<string, Uint8Array> = {
    "assets/test/textures/item/tick.png": await solidTexture(green),
  };
  for (const name of ["a_live", "b_old", "c_live", "d_old"]) {
    files["assets/test/items/" + name + ".json"] = json({ model: model("test:item/" + name) });
    files["assets/test/models/item/" + name + ".json"] = json({
      parent: "minecraft:block/cube_all",
      textures: { all: "test:item/tick" },
    });
  }
  await button(page, "Resource pack").click();
  await packInput(page).setInputFiles({
    name: "queue.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(files)),
  });
  await expect(page.locator(".pack-name")).toContainText("queue.zip");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Input item/ }).click();
  // Stall the first model only. All subsequent messages go to real render workers.
  const counts = await page.evaluateHandle(() => {
    const workers = new Set<Worker>();
    const state = { jobs: 0, workers: 0 };
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message) {
      if (Array.isArray(message?.faces)) {
        state.workers = workers.add(this).size;
        if (++state.jobs === 1) return;
      }
      post.call(this, message);
    };
    return state;
  });
  await button(page, "Browse item models").click();
  const icons = page.locator(".pack-choices img");
  await expect(icons).toHaveCount(4);
  const search = field(page, "Find an item model");
  await search.fill("live");
  await expect(icons).toHaveCount(2);
  await page.clock.fastForward(30001);
  await expect(button(page, "test:a_live").locator("img")).toHaveCount(0);
  await expect(button(page, "test:c_live").locator("img")).toHaveJSProperty("naturalWidth", 64);
  expect(await counts.jsonValue()).toEqual({ jobs: 2, workers: 2 });
  // A new search retries the failed icon, requeues both dropped icons and reuses c_live.
  await search.clear();
  await expect(icons).toHaveCount(4);
  await expect(icons.last()).toHaveJSProperty("naturalWidth", 64);
  expect(await counts.jsonValue()).toEqual({ jobs: 5, workers: 2 });
});

test("a failed composite releases its stalled sibling before the next thumbnail", async ({ page }) => {
  await page.clock.install();
  const layer = json({
    textures: { stalled: "test:item/tick" },
    elements: [{ from: [0, 0, 0], to: [16, 16, 1], faces: { south: { texture: "#stalled" } } }],
  });
  await openPack(page, {
    "assets/test/items/composite.json": json({
      model: { type: "composite", models: [model("test:item/first"), model("test:item/second")] },
    }),
    "assets/test/models/item/first.json": layer,
    "assets/test/models/item/second.json": layer,
  });
  await page.getByRole("button", { name: /Input item/ }).click();
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message) {
      if (message?.images?.has("#stalled")) return;
      post.call(this, message);
    };
  });
  await button(page, "Browse item models").click();
  const composite = button(page, "test:composite");
  await expect(composite.locator("img")).toHaveCount(2);
  await page.clock.fastForward(30001);
  await expect(composite.locator("img")).toHaveCount(0);
  await expect(button(page, "test:ui/block").locator("img")).toHaveJSProperty("naturalWidth", 64);
});

test("a textured cube uses the GUI projection and retains all three shaded faces", async ({ page }) => {
  await openPack(page);
  await page.getByRole("button", { name: /Input item/ }).click();
  await field(page, "Item model").fill("test:ui/block");
  const image = button(page, "Excalibur").locator("img");
  await expect(image).toHaveJSProperty("naturalWidth", 64);
  const samples = await image.evaluate((el: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(el, 0, 0);
    return [
      [0, 0],
      [32, 14],
      [18, 37],
      [46, 37],
    ].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
  });
  expect(samples[0][3]).toBe(0);
  for (const [red, green, blue, alpha] of samples.slice(1)) {
    expect(alpha).toBe(255);
    expect(green).toBeGreaterThan(red);
    expect(green).toBeGreaterThan(blue);
  }
  expect(new Set(samples.slice(1).map((color) => color[1])).size).toBe(3);
});

test("cuboids sample the full static PNG and crop only an animation's declared first frame", async ({
  page,
}) => {
  async function stripes(width: number, height: number) {
    const pixels = Buffer.alloc(3 * width * height);
    for (let i = 0; i < width * height; i++) pixels.set(i < (width * height) / 2 ? green : blue, 3 * i);
    return sharp(pixels, { raw: { width, height, channels: 3 } })
      .png()
      .toBuffer();
  }
  const tall = await stripes(16, 32);
  const files: Record<string, Uint8Array> = {
    "assets/test/textures/item/tall.png": tall,
    "assets/test/textures/item/strip.png": await stripes(16, 1),
    "assets/test/textures/item/animated.png": tall,
    "assets/test/textures/item/animated.png.mcmeta": json({
      animation: { frames: [{ index: 1, time: 4 }, 0] },
    }),
  };
  for (const name of ["tall", "strip", "animated"]) {
    files["assets/test/items/" + name + ".json"] = json({ model: model("test:item/" + name) });
    files["assets/test/models/item/" + name + ".json"] = json({
      textures: { front: "test:item/" + name },
      elements: [
        { from: [0, 0, 0], to: [16, 16, 1], shade: false, faces: { south: { texture: "#front" } } },
      ],
    });
  }
  await button(page, "Resource pack").click();
  await packInput(page).setInputFiles({
    name: "sheets.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(files)),
  });
  await expect(page.locator(".pack-name")).toContainText("sheets.zip");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Input item/ }).click();
  const image = button(page, "Excalibur").locator("img");
  async function samples(name: string) {
    await field(page, "Item model").fill("");
    await expect(image).toHaveCount(0);
    await field(page, "Item model").fill("test:" + name);
    await expect(image).toHaveJSProperty("naturalWidth", 64);
    return image.evaluate((el: HTMLImageElement) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(el, 0, 0);
      return [
        [16, 16],
        [48, 16],
        [16, 48],
      ].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    });
  }
  expect(await samples("tall")).toEqual([green, green, blue]);
  expect(await samples("strip")).toEqual([green, blue, green]);
  expect(await samples("animated")).toEqual([blue, blue, blue]);
});
