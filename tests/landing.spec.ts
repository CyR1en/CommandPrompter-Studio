import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { maxBytes, parseFile, serialize } from "../src/model";
import { templates } from "../src/templates";

const tutorial = (page: Page) => page.getByRole("dialog", { name: "Guided tutorial" });
const start = (page: Page) => page.getByRole("button", { name: "Guided tutorial" });
const motion = (page: Page) => page.getByRole("button", { name: /island animation/ });
const studio = (page: Page) => page.getByRole("link", { name: "Open Studio" });
const menu = (page: Page) => page.getByRole("button", { name: "CommandPrompter workspace options" });
const newAnvil = async (page: Page) => {
  await page.getByRole("button", { name: "New preset", exact: true }).click();
  await page.getByRole("button", { name: "Create preset", exact: true }).click();
};
const storage = (page: Page) =>
  page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]);

// Sample the cube and waterfall independently, without tying the test to exact render times.
const islandFrame = (page: Page) =>
  page.locator(".island-art canvas").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const sample = (x: number, y: number) =>
      ctx.getImageData(x, y, 48, 72).data.reduce((sum, channel) => sum + channel, 0);
    return [sample(364, 211), sample(110, 540)];
  });

// Read narrow strips at the viewport edges. A centered image with clipped
// clouds can still look fine if a test only samples the middle of the scene.
const skyEdges = (page: Page) =>
  page.locator(".island-sky").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    return [0, canvas.width - 12].map((x) => {
      const strip = ctx.getImageData(x, canvas.height * 0.25, 12, canvas.height * 0.55);
      return strip.data.reduce((sum, value) => sum + value, 0);
    });
  });

const scene = (page: Page) => Promise.all([islandFrame(page), skyEdges(page)]);

// Media changes arrive on the browser's own clock, even when animation frames are mocked.
async function changeMotion(page: Page, reducedMotion: "reduce" | "no-preference") {
  const change = await page.evaluateHandle(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    return {
      delivered: new Promise<void>((resolve) =>
        media.addEventListener("change", () => resolve(), { once: true }),
      ),
    };
  });
  await page.emulateMedia({ reducedMotion });
  await change.evaluate(({ delivered }) => delivered);
  await change.dispose();
}

test.describe("static home page", () => {
  test.use({ javaScriptEnabled: false });

  test("the introduction, resources and policies are readable before Studio loads", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Build Minecraft prompts visually." })).toBeVisible();
    await expect(page.locator("noscript")).toBeVisible();
    await expect(page.locator(".island")).toBeVisible();
    await expect(page.locator(".island-motion")).toBeHidden();
    expect(await page.locator("noscript").textContent()).toContain("Enable JavaScript");
    await expect(page.getByRole("link", { name: /Documentation/ })).toHaveAttribute(
      "href",
      "https://cyr1en.gitbook.io/commandprompter/",
    );
    await expect(page.getByRole("link", { name: /GitHub/ })).toHaveAttribute(
      "href",
      "https://github.com/CyR1en/CommandPrompter-Studio",
    );
    await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/legal/#privacy",
    );
    await expect(page.getByRole("link", { name: "Terms of Service" })).toHaveAttribute(
      "href",
      "/legal/#terms",
    );
  });
});

test("the island pauses by keyboard, during the tutorial and when reduced motion turns on", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await expect(motion(page)).toHaveAccessibleName("Pause island animation");
  await expect.poll(() => islandFrame(page)).not.toContain(0);
  const [cube, water] = await islandFrame(page);
  await page.clock.runFor(400);
  const next = await islandFrame(page);
  expect(next[0]).not.toBe(cube);
  expect(next[1]).not.toBe(water);

  await motion(page).press("Enter");
  await expect(motion(page)).toHaveAccessibleName("Play island animation");
  const paused = await scene(page);
  await page.clock.runFor(400);
  expect(await scene(page)).toEqual(paused);
  await changeMotion(page, "reduce");
  await changeMotion(page, "no-preference");
  await page.clock.runFor(400);
  expect(await scene(page)).toEqual(paused);
  await expect(motion(page)).toHaveAccessibleName("Play island animation");
  await motion(page).press("Space");
  await expect.poll(() => scene(page)).not.toEqual(paused);

  await start(page).click();
  await expect(tutorial(page)).toBeVisible();
  const covered = await scene(page);
  await page.clock.runFor(400);
  expect(await scene(page)).toEqual(covered);
  await page.keyboard.press("Escape");
  await expect.poll(() => scene(page)).not.toEqual(covered);
  await changeMotion(page, "reduce");
  await expect(motion(page)).toHaveAccessibleName("Play island animation");
  const still = await scene(page);
  await page.clock.runFor(400);
  expect(await scene(page)).toEqual(still);
  await changeMotion(page, "no-preference");
  await expect(motion(page)).toHaveAccessibleName("Pause island animation");
  await expect.poll(() => scene(page)).not.toEqual(still);
  expect(await storage(page)).toEqual(["{}", "{}"]);
});

test("the home page opens Studio on request and preserves the returning workspace", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await page.goto("/");
  await expect(page).toHaveTitle("CommandPrompter Studio");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Build Minecraft");
  await expect(start(page)).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
  expect(await storage(page)).toEqual(["{}", "{}"]);
  expect(requests.filter((path) => /\/items\b.*\.webp/.test(path))).toEqual([]);
  expect(
    await page.locator(".island").evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBeGreaterThan(0);
  await studio(page).click();
  await expect(page).toHaveURL("/studio/");
  await expect(page).toHaveTitle("Editor · CommandPrompter Studio");
  await newAnvil(page);
  await page.getByLabel("Window title", { exact: true }).fill("My workshop");
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Studio home" }).click();
  await expect(page).toHaveURL("/");
  await expect(studio(page)).toBeVisible();
  await page.goto("/studio?source=bookmark");
  await expect(page).toHaveURL("/studio/?source=bookmark");
  await expect(page.getByLabel("Window title", { exact: true })).toHaveValue("My workshop");
});

test("practice uses a real preview and exports an isolated, importable preset", async ({ page }) => {
  await page.goto("/");
  await start(page).press("Enter");
  const dialog = tutorial(page);
  const title = dialog.getByLabel("Window title");
  const next = dialog.getByRole("button", { name: "Next" });
  await title.fill("");
  await expect(next).toBeDisabled();
  await title.fill("My practice forge");
  await dialog.getByRole("button", { name: "Amethyst Shard" }).click();
  await expect(dialog.locator(".mc-title").first()).toHaveText("My practice forge");
  await next.click();
  const answer = dialog.getByLabel("Sample anvil answer");
  await answer.fill("cancel");
  await answer.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("Cancelled");
  await answer.fill("Moonlight");
  await answer.press("Enter");
  await expect(dialog.getByRole("status")).toContainText("Moonlight");
  await next.click();
  await expect(dialog).toContainText("/say <@rename_item>");
  await expect(dialog).toContainText("/say Moonlight");
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(answer).toHaveValue("Moonlight");
  await answer.fill("&a{Daylight}");
  await next.click();
  await expect(dialog).toContainText("/say Daylight");
  await dialog.getByRole("button", { name: "Back" }).click();
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(title).toHaveValue("My practice forge");
  await next.click();
  await next.click();
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download this example" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("presets.json");
  const sample = parseFile(readFileSync(await file.path(), "utf8"));
  expect(sample.entries).toEqual([
    {
      ...templates.anvil,
      title: "My practice forge",
      left_button: { ...templates.anvil.left_button, button_icon: "AMETHYST_SHARD" },
    },
  ]);
  expect(await storage(page)).toEqual(["{}", "{}"]);
  await studio(page).click();
  await expect(page.getByRole("heading", { name: "Create your first preset" })).toBeVisible();
  await page.getByRole("button", { name: "Import file" }).click();
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles(await file.path());
  await page.getByRole("button", { name: "Import presets" }).click();
  await expect(page.getByLabel("Window title", { exact: true })).toHaveValue("My practice forge");
});

test("the tutorial rejects an oversized title before serializing the preset", async ({ page }) => {
  await page.goto("/");
  await start(page).click();
  const dialog = tutorial(page);
  const title = dialog.getByLabel("Window title");
  await expect(title).toBeVisible();
  const oversized = await page.evaluateHandle((limit) => {
    const calls: number[] = [];
    JSON.stringify = new Proxy(JSON.stringify, {
      apply(stringify, receiver, args) {
        const value = args[0]?.prompts?.[0]?.title;
        if (value && new TextEncoder().encode(value).length >= limit) calls.push(value.length);
        return Reflect.apply(stringify, receiver, args);
      },
    });
    return calls;
  }, maxBytes);
  // Even WebKit's native 524,288-character input cap leaves this over the byte limit.
  await title.fill("界".repeat(maxBytes + 1));
  await expect(dialog.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(dialog).toContainText(/shorten.*title.*1 MiB/i);
  expect(await oversized.jsonValue()).toEqual([]);
  await title.fill("Forge");
  await expect(dialog.getByRole("button", { name: "Next" })).toBeEnabled();
});

test("the tutorial accepts a 1 MiB example and explains how to fix a larger one", async ({ page }) => {
  await page.goto("/");
  await start(page).click();
  const dialog = tutorial(page);
  const title = dialog.getByLabel("Window title");
  const next = dialog.getByRole("button", { name: "Next" });
  const compact = JSON.stringify(serialize({ entries: [{ ...templates.anvil, title: "" }] }));
  const available = maxBytes - Buffer.byteLength(compact);
  const fits = "界".repeat(Math.floor(available / 3)) + "x".repeat(available % 3);
  await title.fill(fits + "x");
  await expect(next).toBeDisabled();
  await expect(dialog).toContainText(/shorten.*title.*1 MiB/i);
  await title.fill(fits);
  await next.click();
  await next.click();
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download this example" }).click();
  const file = readFileSync(await (await downloading).path());
  expect(file.byteLength).toBe(maxBytes);
  expect(parseFile(file.toString()).entries).toHaveLength(1);
});

test("closing or replaying the tutorial preserves focus, presets and configuration", async ({
  page,
}) => {
  await page.goto("/");
  await start(page).click();
  await tutorial(page).getByLabel("Window title").fill("Temporary");
  await page.keyboard.press("Escape");
  await expect(start(page)).toBeFocused();
  await start(page).press("Space");
  await expect(tutorial(page).getByLabel("Window title")).toHaveValue(templates.anvil.title);
  await tutorial(page).getByRole("button", { name: "Close tutorial" }).click();
  await expect(start(page)).toBeFocused();
  await studio(page).click();
  await newAnvil(page);
  const local = page.getByLabel("Window title", { exact: true });
  await local.fill("Saved title");
  for (const name of ["Presets", "Configuration"]) {
    await page.getByRole("button", { name, exact: true }).click();
    if (name === "Configuration")
      await page.getByLabel("Prompt prefix", { exact: true }).fill("My prefix");
    await menu(page).press("Enter");
    const before = await storage(page);
    await page.getByRole("menuitem", { name: "Guided tutorial" }).press("Enter");
    const dialog = tutorial(page);
    await expect(dialog.getByLabel("Window title")).toHaveValue(templates.anvil.title);
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await dialog.getByLabel("Window title").fill("Temporary");
    await dialog.getByRole("button", { name: "Next" }).click();
    await dialog.getByRole("button", { name: "Next" }).click();
    await dialog.getByRole("button", { name: "Finish" }).click();
    await expect(menu(page)).toBeFocused();
    expect(await storage(page)).toEqual(before);
  }
  await expect(page.getByLabel("Prompt prefix", { exact: true })).toHaveValue("My prefix");
  await page.getByRole("button", { name: "Presets", exact: true }).click();
  await expect(local).toHaveValue("Saved title");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(local).toHaveValue(templates.anvil.title);
});

test("a server link opened on the home page goes straight to consent and clears its fragment", async ({
  page,
}) => {
  const connections: string[] = [];
  page.on("websocket", (socket) => connections.push(socket.url()));
  await page.goto("/");
  await expect(studio(page)).toBeVisible();
  await page.evaluate(() => {
    location.hash = "live=" + "a".repeat(32);
  });
  await expect(page).toHaveURL("/studio/");
  await expect(page.getByRole("dialog")).toContainText("one-time link is ready");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect(connections).toEqual([]);
});

test.describe("touch screens", () => {
  test.use({ hasTouch: true, reducedMotion: "reduce" });

  test("the mobile sky reaches both edges, drifts and lights up under a touch", async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 440, height: 840 });
    await page.goto("/");
    await expect(motion(page)).toHaveAccessibleName("Play island animation");
    await expect.poll(() => skyEdges(page)).not.toContain(0);
    const still = await skyEdges(page);
    const sky = page.locator(".island-sky");
    const light = () =>
      sky.evaluate((canvas: HTMLCanvasElement) => {
        const ctx = canvas.getContext("2d")!;
        const patch = ctx.getImageData(canvas.width * 0.15, canvas.height * 0.24, 12, 12);
        return patch.data.reduce((sum, value, i) => sum + (i % 4 === 3 ? value : 0), 0);
      });
    const bounds = (await sky.boundingBox())!;
    const tap = () => page.touchscreen.tap(66, bounds.y + bounds.height * 0.24);
    const night = await light();
    await tap();
    await page.clock.runFor(250);
    expect(await skyEdges(page)).toEqual(still);
    expect(await light()).toBe(night);
    await motion(page).tap();
    await page.clock.runFor(500);
    const moving = await skyEdges(page);
    expect(moving[0]).not.toBe(still[0]);
    expect(moving[1]).not.toBe(still[1]);
    await tap();
    await page.clock.runFor(80);
    expect(await light()).toBeGreaterThan(night + 1000);
    await page.clock.runFor(2000);
    expect(await light()).toBeLessThan(night + 1000);
  });

  test("an island initially stopped by reduced motion starts when the preference changes", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(motion(page)).toHaveAccessibleName("Play island animation");
    expect(await islandFrame(page)).toEqual([0, 0]);
    await changeMotion(page, "no-preference");
    await page.clock.runFor(400);
    expect(await islandFrame(page)).not.toContain(0);
    await expect(motion(page)).toHaveAccessibleName("Pause island animation");
  });

  test("a manual pause overrides later motion preferences on touch screens", async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(motion(page)).toHaveAccessibleName("Play island animation");
    expect(await islandFrame(page)).toEqual([0, 0]);
    await motion(page).tap();
    await expect.poll(() => islandFrame(page)).not.toContain(0);
    await expect(motion(page)).toHaveAccessibleName("Pause island animation");
    await motion(page).tap();
    await expect(motion(page)).toHaveAccessibleName("Play island animation");
    const paused = await scene(page);
    await changeMotion(page, "no-preference");
    await page.clock.runFor(400);
    expect(await scene(page)).toEqual(paused);
  });

  test("both entry choices and tutorial navigation fit small and rotated screens", async ({ page }) => {
    await page.goto("/");
    const sizes = [
      [280, 653],
      [320, 568],
      [390, 844],
      [768, 1024],
      [568, 320],
      [667, 375],
      [844, 390],
    ];
    for (const [width, height] of [[320, 480], [623, 541], [652, 256], [1024, 516], ...sizes]) {
      await page.setViewportSize({ width, height });
      await expect(studio(page)).toBeInViewport({ ratio: 1 });
      await expect(start(page)).toBeInViewport({ ratio: 1 });
      await expect(motion(page)).toBeInViewport({ ratio: 1 });
      await motion(page).tap({ trial: true });
      const sky = (await page.locator(".island-sky").boundingBox())!;
      expect(sky.x).toBeLessThanOrEqual(0.5);
      expect(sky.x + sky.width).toBeGreaterThanOrEqual(width - 0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }
    await start(page).tap();
    const dialog = tutorial(page);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const next = dialog.getByRole("button", { name: "Next" });
      await expect(next).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole("button", { name: "Close tutorial" })).toBeInViewport({ ratio: 1 });
      expect(await dialog.locator(".lesson").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      await next.tap();
      await dialog.getByRole("button", { name: "Paper", exact: true }).tap();
      await expect(dialog.getByRole("status")).toContainText("Excalibur");
      await next.tap();
      await expect(studio(page)).toBeInViewport({ ratio: 1 });
      await dialog.getByRole("button", { name: "Back" }).tap();
      await dialog.getByRole("button", { name: "Back" }).tap();
    }
    await dialog.getByRole("button", { name: "Close tutorial" }).tap();
    await expect(tutorial(page)).toHaveCount(0);
  });
});
