import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { filenames, storageKey } from "../src/config/files";
import { serialize } from "../src/model";
import { starter, templates } from "../src/templates";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const empty = (page: Page) => page.getByRole("heading", { name: "Create your first preset" });
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("cmdp.studio.v1"));
const previous = () => ({ doc: serialize(starter()), index: 0, id: templates.anvil.id });

test("a fresh library exports no presets and Configuration exports the repository defaults", async ({
  page,
}) => {
  await page.goto("/studio/");
  await expect(empty(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Select / })).toHaveCount(0);
  await expect(button(page, "Undo")).toBeDisabled();
  await button(page, "Export").click();
  const file = page.waitForEvent("download");
  await button(page, "Download file").click();
  expect(JSON.parse(readFileSync(await (await file).path(), "utf8"))).toEqual({
    prompts: [],
    post_commands: [],
  });
  const initial = await saved(page);
  await button(page, "Configuration").click();
  await button(page, "Export").click();
  await button(page, "Both files").click();
  const archive = page.waitForEvent("download");
  await button(page, "Download ZIP").click();
  const files = unzipSync(readFileSync(await (await archive).path()));
  for (const name of filenames) {
    expect(strFromU8(files[name])).toBe(readFileSync("fixtures/" + name, "utf8"));
    expect(await page.evaluate((key) => localStorage.getItem(key), storageKey(name))).toBeNull();
  }
  await button(page, "Presets").click();
  await page.reload();
  await expect(empty(page)).toBeVisible();
  expect(await saved(page)).toBe(initial);
});

test("the prior automatic examples stay out of the way until explicitly loaded", async ({ page }) => {
  await page.goto("/");
  const original = JSON.stringify(previous());
  await page.evaluate((raw) => localStorage.setItem("cmdp.studio.v1", raw), original);
  await page.goto("/studio/");
  await expect(empty(page)).toBeVisible();
  expect(await saved(page)).toBe(original);
  await button(page, "Load example presets").click();
  await expect(button(page, "Select rename_item")).toBeVisible();
  await page.reload();
  await expect(button(page, "Select rename_item")).toBeVisible();
});

test("an existing selection from the previous release is preserved", async ({ page }) => {
  await page.goto("/");
  const original = JSON.stringify({ ...previous(), index: 1, id: templates.chat.id });
  await page.evaluate((raw) => localStorage.setItem("cmdp.studio.v1", raw), original);
  await page.goto("/studio/");
  await expect(button(page, "Select enter_reason")).toHaveAttribute("aria-current", "true");
  expect(await saved(page)).toBe(original);
});

test("a previously edited example and custom settings survive the upgrade", async ({ page }) => {
  await page.goto("/");
  const record = previous();
  record.doc.prompts[0] = { ...templates.anvil, title: "My workshop" };
  const original = JSON.stringify(record);
  await page.evaluate(
    ({ raw, key }) => {
      localStorage.setItem("cmdp.studio.v1", raw);
      localStorage.setItem(key, "Prompt-Timeout: 90\n");
    },
    { raw: original, key: storageKey("config.yml") },
  );
  await page.goto("/studio/");
  await expect(page.getByLabel("Window title", { exact: true })).toHaveValue("My workshop");
  await button(page, "Configuration").click();
  await expect(page.getByLabel("Prompt timeout", { exact: true })).toHaveValue("90");
  expect(await saved(page)).toBe(original);
});

test("creating the first preset adds only that preset and undo returns to an empty library", async ({
  page,
}) => {
  await page.goto("/studio/");
  await button(page, "New preset").click();
  await page.getByLabel("Preset ID", { exact: true }).fill("first_prompt");
  await button(page, "Create preset").click();
  await expect(button(page, "Select first_prompt")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Select / })).toHaveCount(1);
  await button(page, "Undo").click();
  await expect(empty(page)).toBeVisible();
  await page.reload();
  await expect(empty(page)).toBeVisible();
});

test("first-use controls fit on narrow and rotated screens", async ({ page }) => {
  await page.goto("/studio/");
  const main = page.getByRole("main");
  for (const [width, height] of [
    [280, 653],
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(empty(page)).toBeInViewport({ ratio: 1 });
    for (const name of ["New preset", "Import file", "Load example presets"]) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    expect(await main.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  }
});
