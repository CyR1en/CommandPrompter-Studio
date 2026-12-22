import { expect, test, type Page, type Locator, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { storageKey } from "../src/config/files";
import { templates } from "../src/templates";
import { exportText, parseFile, serialize } from "../src/model";

const errors = new WeakMap<Page, string[]>();
const button = (p: Page | Locator, name: string) => p.getByRole("button", { name, exact: true });
const select = (p: Page, id: string) => button(p, "Select " + id).click();
const editor = (p: Page | Locator, name: string) => p.getByLabel(name, { exact: true });
const modal = (p: Page) => p.getByRole("dialog");
const sampleResult = (page: Page) => page.locator(".sample-result").getByRole("status");

test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (e) => list.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") list.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error("Content policy blocked", event.violatedDirective, event.blockedURI);
    });
  });
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await expect(page.getByRole("heading", { name: "Rename Item" })).toBeVisible();
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

async function download(page: Page, info: TestInfo, name: string) {
  const pending = page.waitForEvent("download");
  await button(page, "Download file").click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("presets.json");
  const path = info.outputPath(name);
  await file.saveAs(path);
  return JSON.parse(readFileSync(path, "utf8"));
}

test("live anvil, material picker, input validation and local reload", async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('8px "Game"'))).toBeTruthy();
  await expect(page.locator(".mc-anvil")).toHaveCSS("background-image", /anvil.png/);
  await editor(page, "Window title").fill("My forge");
  await expect(page.locator(".mc-anvil .mc-title").first()).toHaveText("My forge");
  await button(page, "Format Window title").click();
  await button(page, "Gold").click();
  await expect(editor(page, "Window title")).toHaveValue("<gold>My forge</gold>");
  await expect(
    page.locator(".mc-title").first().getByText("My forge", { exact: true }).last(),
  ).toHaveCSS("color", "rgb(255, 170, 0)");
  await editor(page, "Initial text").fill("Aurelia");
  await expect(editor(page, "Sample anvil answer")).toHaveValue("Aurelia");
  await page.getByRole("button", { name: /Input item/ }).click();
  await button(page, "Material").click();
  await editor(page, "Find a material").fill("amethyst shard");
  await button(page, "Amethyst Shard").click();
  await button(page, "Aurelia").hover();
  await expect(page.getByRole("tooltip").first()).toContainText("Type a new name");
  await button(page, "Behavior").click();
  await page.getByRole("combobox", { name: "Answer type" }).click();
  await page.getByRole("option", { name: "Integer" }).click();
  await editor(page, "Sample anvil answer").press("Enter");
  await expect(sampleResult(page)).toContainText("valid integer");
  await editor(page, "Sample anvil answer").fill("27");
  await button(page, "Paper").click();
  await expect(sampleResult(page)).toContainText("27");
  await page.reload();
  await expect(editor(page, "Initial text")).toHaveValue("Aurelia");
  await expect(page.getByText("Amethyst Shard", { exact: true })).toBeVisible();
});

test("the item picker labels only the items that need a newer server", async ({ page }) => {
  await page.getByRole("button", { name: /Input item/ }).click();
  const material = button(page, "Material");
  await expect(material).not.toContainText("+");
  await material.click();
  await editor(page, "Find a material").fill("sign");
  await expect(button(page, "Oak Sign")).toHaveText("");
  const poplar = button(page, "Poplar Sign, 26.3+");
  await expect(poplar).toHaveText("26.3+");
  await expect(page.locator(".material-grid .release")).toHaveCount(2);
  await poplar.hover();
  await expect(page.getByRole("tooltip").first()).toContainText("Java 26.3 or newer");
  await poplar.click();
  await expect(material).toHaveText("Poplar Sign26.3+");
});

test("an item can borrow the look of another without a resource pack", async ({ page }, info) => {
  await page.getByRole("button", { name: /Input item/ }).click();
  await button(page, "Choose an item for Item model").click();
  await editor(page, "Find a material").fill("golden apple");
  await button(page, "Golden Apple").click();
  await expect(editor(page, "Item model")).toHaveValue("minecraft:golden_apple");
  await expect(button(page, "Material")).toHaveText("Diamond Sword");
  await button(page, "Export").click();
  const { prompts } = await download(page, info, "borrowed.json");
  expect(prompts.find((p: { id: string }) => p.id === "rename_item").left_button).toMatchObject({
    button_icon: "DIAMOND_SWORD",
    item_model: "minecraft:golden_apple",
  });
});

test("import a plugin file, recover from a bad import, export and undo", async ({ page }, info) => {
  const fixture = JSON.parse(readFileSync("fixtures/presets.json", "utf8"));
  await button(page, "Import").click();
  await editor(page, "Paste JSON").fill('{"prompts":[');
  await expect(page.getByRole("alert")).toContainText("Line");
  await expect(button(page, "Replace library")).toBeDisabled();
  await modal(page).locator("input[type=file]").setInputFiles("fixtures/presets.json");
  await button(page, "Replace library").click();
  await expect(button(page, "Select reason_prompt")).toBeVisible();
  await button(page, "Export").click();
  await expect(editor(page, "Exported JSON")).toContainText("reason_prompt");
  const saved = await download(page, info, "roundtrip.json");
  expect(saved).toEqual(fixture);
  await button(page, "Undo").click();
  await expect(button(page, "Select rename_item")).toBeVisible();
  await button(page, "Redo").click();
  await expect(button(page, "Select reason_prompt")).toBeVisible();
});

test("reloading a library keeps the sample until the active preset changes", async ({ page }) => {
  const sample = editor(page, "Sample anvil answer");
  await sample.fill("Sky");
  async function replace(prompt: typeof templates.anvil) {
    await button(page, "Import").click();
    await editor(page, "Paste JSON").fill(JSON.stringify({ prompts: [prompt, templates.chat] }));
    await button(page, "Replace library").click();
    await expect(modal(page)).toHaveCount(0);
  }
  await replace(templates.anvil);
  await expect(sample).toHaveValue("Sky");
  await replace({ ...templates.anvil, prompt_text: "Cloud" });
  await expect(sample).toHaveValue("Cloud");
  await sample.fill("Moon");
  await select(page, "enter_reason");
  await select(page, "rename_item");
  await expect(sample).toHaveValue("Cloud");
});

test("renaming a command keeps sample answers private to the selected entry", async ({ page }) => {
  await select(page, "send_message");
  const answers = page.getByRole("textbox", { name: "Sample answers · one per line" });
  const id = editor(page, "Preset ID");
  await answers.fill("41\nBlue");
  await id.fill("announce");
  await expect(answers).toHaveValue("41\nBlue");
  await button(page, "Undo").click();
  await expect(id).toHaveValue("send_message");
  await expect(answers).toHaveValue("41\nBlue");
  await button(page, "Redo").click();
  await expect(id).toHaveValue("announce");
  await expect(answers).toHaveValue("41\nBlue");

  await button(page, "Options for announce").first().click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(answers).toHaveValue("25");
  await answers.fill("Copy only");
  await id.fill("announce");
  await expect(answers).toHaveValue("Copy only");
  await button(page, "Select announce").first().click();
  await expect(answers).toHaveValue("25");
});

test("moving a preset or deleting an earlier entry keeps only the active sample", async ({ page }) => {
  async function action(id: string, name: string) {
    await button(page, "Options for " + id)
      .first()
      .click();
    await page.getByRole("menuitem", { name, exact: true }).click();
    if (name === "Delete") await button(modal(page), "Delete").click();
  }
  await select(page, "send_message");
  const answers = page.getByRole("textbox", { name: "Sample answers · one per line" });
  await answers.fill("41\nBlue");
  await action("rename_item", "Delete");
  await expect(answers).toHaveValue("41\nBlue");
  await button(page, "Undo").click();
  await button(page, "JSON").click();
  await button(page, "Back to preview").click();
  await expect(answers).toHaveValue("41\nBlue");
  await action("send_message", "Duplicate");
  await expect(answers).toHaveValue("25");
  await answers.fill("Copy only");
  await action("send_message_copy", "Move up");
  await expect(answers).toHaveValue("Copy only");
  await action("send_message_copy", "Delete");
  await expect(answers).toHaveValue("25");

  await select(page, "enter_reason");
  const chat = editor(page, "Sample chat answer");
  await chat.fill("Away");
  await action("enter_reason", "Move up");
  await expect(chat).toHaveValue("Away");
  await editor(page, "Preset ID").fill("absence");
  await expect(chat).toHaveValue("Away");
});

test("start a blank document, create, duplicate, delete, and export only the selection", async ({
  page,
}, info) => {
  await button(page, "CommandPrompter workspace options").click();
  await page.getByRole("menuitem", { name: "New blank library" }).click();
  await button(page, "Start blank").click();
  await button(page, "New preset").click();
  await modal(page).getByRole("button", { name: /^Sign/ }).click();
  await editor(modal(page), "Preset ID").fill("teleport_home");
  await button(page, "Create preset").click();
  await expect(button(page, "Select teleport_home")).toBeVisible();
  await button(page, "Options for teleport_home").first().click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(editor(page, "Preset ID")).toHaveValue("teleport_home_copy");
  await editor(page, "Preset ID").fill("teleport_home");
  await button(page, "Export").click();
  await expect(modal(page)).toContainText("Duplicate ID");
  await expect(button(page, "Download file")).toBeDisabled();
  await button(page, "Close").click();
  await editor(page, "Preset ID").fill("second_home");
  await button(page, "Export").click();
  await button(page, "Selected preset only").click();
  const doc = await download(page, info, "selected.json");
  expect(doc.prompts.map((p: { id: string }) => p.id)).toEqual(["second_home"]);
  await button(page, "Options for second_home").first().click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await button(page, "Delete").click();
  await expect(button(page, "Select second_home")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(button(page, "Select second_home")).toBeVisible();
});

test("raw JSON editing is transactional and respects invalid drafts", async ({ page }) => {
  await button(page, "JSON").click();
  const code = editor(page, "Preset JSON");
  await code.fill('{"type":"anvil"}');
  await button(page, "Apply JSON").click();
  await expect(page.getByRole("alert")).toContainText("id");
  await expect(button(page, "Export")).toBeDisabled();
  await code.fill(JSON.stringify({ ...templates.anvil, id: "buff_name", prompt_text: "Wand" }));
  await button(page, "Apply JSON").click();
  await expect(editor(page, "Sample anvil answer")).toHaveValue("Wand");
  await expect(editor(page, "Preset ID")).toHaveValue("buff_name");
  await button(page, "JSON").click();
  await code.fill("{");
  await button(page, "Discard edits").click();
  await expect(editor(page, "Preset ID")).toHaveValue("buff_name");
});

test("test every prompt, including chat, sign answers, paged controls and dialogs", async ({ page }) => {
  await select(page, "enter_reason");
  await button(page, "[Cancel]").hover();
  await expect(page.getByRole("tooltip")).toHaveText("Click to cancel");
  await editor(page, "Sample chat answer").fill("away");
  await editor(page, "Sample chat answer").press("Enter");
  await expect(sampleResult(page)).toContainText("away");
  await editor(page, "Sample chat answer").fill("back");
  await expect(sampleResult(page)).toHaveCount(0);
  await select(page, "set_home");
  await editor(page, "Sample sign line 1").fill("Meadow");
  await button(page, "Done").click();
  await expect(sampleResult(page)).toContainText("Meadow");
  await select(page, "create_warp");
  await editor(page, "Confirm tooltip").fill("<aqua>Save this warp</aqua>");
  await button(page, "Create").hover();
  await expect(page.getByRole("tooltip")).toHaveText("Save this warp");
  await expect(page.getByRole("tooltip").getByText("Save this warp")).toHaveCSS(
    "color",
    "rgb(85, 255, 255)",
  );
  await editor(page, "Warp name").fill("Bay");
  await button(page, "Access").click();
  await button(page, "Full screen").click();
  await expect(editor(modal(page), "Warp name")).toHaveValue("Bay");
  await button(modal(page), "Create").click();
  await button(modal(page), "Exit full screen").click();
  await expect(sampleResult(page)).toContainText("Bay · Friends · 25");
  await select(page, "select_player");
  await button(page, "Alex").click();
  await expect(sampleResult(page)).toContainText("Alex");
  await page
    .locator(".mc-window")
    .getByRole("button", { name: /Search/ })
    .click();
  await editor(page, "Sample anvil answer").fill("Noor");
  await editor(page, "Sample anvil answer").press("Enter");
  await expect(button(page, "Noor")).toBeVisible();
  await expect(button(page, "Alex")).toHaveCount(0);
  await select(page, "choose_item");
  await button(page, "Stone").click();
  await expect(sampleResult(page)).toContainText("minecraft:stone");
  await select(page, "confirm_trade");
  await button(page, "Accept").click();
  await expect(sampleResult(page)).toContainText("Confirmed");
  await select(page, "send_message");
  await expect(page.locator(".sample-action code")).toContainText("msg Steve");
});

test("switch scenes, zoom, use an intro title and try the full screen", async ({ page }) => {
  await button(page, "Preview settings").click();
  await button(page, "Plains").click();
  await expect(page.locator(".wallpaper")).toHaveCSS("background-image", /plains.webp/);
  await page.getByRole("switch", { name: "Show sample inventory" }).click();
  await expect(page.locator(".mc-count")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button(page, "Zoom in").click();
  await expect(button(page, "125%")).toBeVisible();
  await button(page, "Reset preview").click();
  await expect(button(page, "100%")).toBeVisible();
  await button(page, "Behavior").click();
  await page.getByRole("switch", { name: "Intro title" }).click();
  await editor(page, "Main title").fill("Hello");
  await editor(page, "Duration").fill("300");
  await button(page, "Preview title").click();
  await expect(page.locator(".mc-before-title")).toContainText("Hello");
  await button(page, "Skip title").click();
  await editor(page, "Sample anvil answer").fill("Cloud");
  await button(page, "Test prompt").click();
  await expect(editor(modal(page), "Sample anvil answer")).toHaveValue("Cloud");
  await editor(modal(page), "Sample anvil answer").fill("Sky");
  await button(modal(page), "Paper").click();
  await expect(modal(page).getByRole("status")).toContainText("Sky");
  await button(modal(page), "Exit full screen").click();
  await expect(modal(page)).toHaveCount(0);
  await expect(button(page, "Test prompt")).toBeFocused();
  await expect(editor(page, "Sample anvil answer")).toHaveValue("Sky");
  await button(page, "JSON").click();
  await button(page, "Back to preview").click();
  await expect(editor(page, "Sample anvil answer")).toHaveValue("Sky");
  await expect(sampleResult(page)).toContainText("Sky");
  await button(page, "Reset preview").click();
  await expect(editor(page, "Sample anvil answer")).toHaveValue("Excalibur");
  await expect(sampleResult(page)).toHaveCount(0);
});

test.describe("touch navigation", () => {
  test.use({ hasTouch: true });
  test("the anvil field covers the red placeholder at fractional scale", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await button(page, "Zoom out").tap();
    await button(page, "Zoom out").tap();
    await expect(button(page, "50%")).toBeVisible();
    // Inspect the painted edges too. Layout rectangles can agree while textures round differently.
    const { x, y, width, height } = (await page.locator(".mc-anvil-field").boundingBox())!;
    const shot = await page.screenshot({
      clip: { x: x - 2, y: y - 2, width: width + 4, height: height + 4 },
    });
    const rgb = await sharp(shot).removeAlpha().raw().toBuffer();
    let red = 0;
    for (let i = 0; i < rgb.length; i += 3) {
      if (rgb[i] > 230 && rgb[i + 1] < 25 && rgb[i + 2] < 25) red++;
    }
    expect(red).toBe(0);
  });

  test("browsing leaves the keyboard closed and the search shortcut focuses the field", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 740 });
    await button(page, "Browse presets").tap();
    await expect(modal(page)).toBeFocused();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await button(page, "Close presets").tap();
    await page.keyboard.press("/");
    await expect(editor(page, "Search presets")).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(modal(page)).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 740 });
    await expect(button(page, "Browse presets")).toBeVisible();
    await expect(modal(page)).toHaveCount(0);
  });

  test("landscape safe areas leave room for chat and dialog controls after submitting", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Safe area emulation requires CDP");
    await select(page, "enter_reason");
    await page.setViewportSize({ width: 844, height: 390 });
    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { left: 47, right: 47, bottom: 21 },
    });
    await button(page, "Full screen").tap();
    const controls = page.locator(".theater .scene-controls");
    await expect(controls).toBeVisible();
    const bar = (await controls.boundingBox())!;
    expect(bar.x).toBeGreaterThanOrEqual(47);
    expect(bar.x + bar.width).toBeLessThanOrEqual(844 - 47);
    expect(bar.y + bar.height).toBeLessThanOrEqual(390 - 21);
    await button(page, "Exit full screen").tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);

    for (let i = 0; i < 3; i++) await button(page, "Zoom in").tap();
    const input = editor(page, "Sample chat answer");
    await input.fill("Landscape");
    await input.press("Enter");
    await expect(sampleResult(page)).toContainText("Landscape");
    await expect(input).toBeInViewport({ ratio: 0.99 });
    await button(page, "Browse presets").tap();
    await select(page, "create_warp");
    await button(page, "Create").tap();
    await expect(sampleResult(page)).toBeVisible();
    await expect(page.locator(".mc-footer")).toBeInViewport({ ratio: 0.99 });
  });
});

test("merge prevents collisions, export all ten types and exercise the action editor", async ({
  page,
}, info) => {
  const all = { entries: Object.values(templates) };
  await button(page, "Import").click();
  await editor(page, "Paste JSON").fill(exportText(all));
  await page.getByLabel("Add to library").check();
  await expect(page.getByRole("alert")).toContainText("already in your library");
  await page.getByLabel("Replace library").check();
  await button(page, "Replace library").click();
  await select(page, "trade_request");
  await editor(page, "Request message").fill("Please approve {player}");
  await expect(page.locator(".mc-chat-log")).toContainText("Please approve Steve");
  await select(page, "check_amount");
  await page.getByRole("switch", { name: "If false" }).click();
  await page.getByLabel("Command", { exact: true }).last().fill("msg {player} Minimum not met");
  await button(page, "Export").click();
  const saved = await download(page, info, "all-kinds.json");
  const doc = serialize(parseFile(JSON.stringify(saved)));
  expect(doc.prompts).toHaveLength(7);
  expect(doc.post_commands).toHaveLength(1);
  expect(doc.approval_gates?.[0].message).toBe("Please approve {player}");
  expect(doc.conditional_post_commands?.[0].if_false?.command).toContain("Minimum");
});

test("phone layout has no sideways scrolling and supports drawer navigation", async ({ page }) => {
  for (const width of [280, 320, 346, 375, 381, 390, 396, 430, 768, 1081, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0);
    const project = await button(page, "CommandPrompter workspace options").boundingBox();
    const undo = await button(page, "Undo").boundingBox();
    expect(project!.x + project!.width, "Workspace menu at " + width).toBeLessThanOrEqual(undo!.x);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await button(page, "Browse presets").click();
  await editor(page, "Search presets").fill("sign");
  await select(page, "set_home");
  await expect(page.locator(".stage")).toBeInViewport({ ratio: 1 });
  await editor(page, "Line 1").fill("Home");
  await expect(editor(page, "Sample sign line 1")).toHaveValue("Home");
  await page.setViewportSize({ width: 320, height: 568 });
  await button(page, "Export").click();
  await expect(button(page, "Download file")).toBeInViewport({ ratio: 1 });
  await expect(button(page, "Copy JSON")).toBeInViewport({ ratio: 1 });
  expect(
    await page.locator(".modal-footer").evaluate((footer) => {
      const bounds = footer.getBoundingClientRect();
      return [...footer.children].every((action) => {
        const r = action.getBoundingClientRect();
        return r.left >= bounds.left && r.right <= bounds.right;
      });
    }),
  ).toBe(true);
});

test("player search stays centered and keeps the filter across full screen and rotation", async ({
  page,
}) => {
  await select(page, "select_player");
  await page.setViewportSize({ width: 390, height: 720 });
  await page
    .locator(".mc-window")
    .getByRole("button", { name: /Search/ })
    .click();
  const search = editor(page, "Sample anvil answer");
  await search.fill("Noor");
  for (const size of [
    { width: 390, height: 720 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await expect
      .poll(() =>
        page.locator(".mc-anvil").evaluate((anvil) => {
          const frame = anvil.getBoundingClientRect();
          const viewport = anvil.closest(".mc-viewport")!.getBoundingClientRect();
          return Math.abs(frame.top - viewport.top) + Math.abs(frame.bottom - viewport.bottom);
        }),
      )
      .toBeLessThan(2);
  }
  await button(page, "Full screen").click();
  await expect(editor(modal(page), "Sample anvil answer")).toHaveValue("Noor");
  await search.press("Enter");
  await button(page, "Exit full screen").click();
  await expect(button(page, "Noor")).toBeVisible();
  await expect(button(page, "Alex")).toHaveCount(0);
});

async function expectCountsInsideIcons(page: Page) {
  await expect(page.locator(".mc-count").first()).toBeVisible();
  const overflow = await page.locator(".mc-count").evaluateAll(async (counts) => {
    await document.fonts.ready;
    return counts
      .filter((count) => {
        const icon = count.parentElement!.firstElementChild!.getBoundingClientRect();
        const r = count.getBoundingClientRect();
        const shadow = icon.width / 16;
        // Fractional zoom can round the two edges to different subpixels.
        return (
          r.left < icon.left - 0.1 ||
          r.top < icon.top - 0.1 ||
          r.right + shadow > icon.right + 0.1 ||
          r.bottom + shadow > icon.bottom + 0.1
        );
      })
      .map((count) => count.textContent);
  });
  expect(overflow).toEqual([]);
}

async function expectSeparateRows(page: Page, ...selectors: string[]) {
  await expect
    .poll(() =>
      page.evaluate((rows) => {
        let edge = -Infinity;
        for (const row of rows) {
          const rect = document.querySelector(row)?.getBoundingClientRect();
          if (!rect || !rect.height || rect.top < edge - 0.1) return row;
          edge = rect.bottom;
        }
        return null;
      }, selectors),
    )
    .toBeNull();
}

test("preview layout keeps stack counts, long answers and zoom controls apart", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".minecraft")).toHaveCSS("transition-duration", "0s");
  await expectCountsInsideIcons(page);
  await editor(page, "Window title").fill("<gold>" + "Long title ".repeat(15) + "</gold>{br}Extra");
  const name = "A".repeat(50);
  await editor(page, "Initial text").fill(name);
  await editor(page, "Sample anvil answer").press("Enter");
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator(".live")).toHaveCount(0);
  await expectSeparateRows(page, ".sample-result", ".mc-viewport", ".scene-controls");
  await expectSeparateRows(page, ".mc-title", ".mc-anvil-field");
  await expect(page.locator(".mc-title").first()).toHaveCSS("text-overflow", "ellipsis");
  await expectCountsInsideIcons(page);
  const item = button(page, name);
  await item.hover();
  const tip = page.locator(".mc-item-tip");
  await expect(tip).toBeVisible();
  const slot = (await item.boundingBox())!;
  const box = (await tip.boundingBox())!;
  expect(box.y + box.height <= slot.y || box.y >= slot.y + slot.height).toBe(true);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await button(page, "Paper").focus();
  await expect(tip).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(tip).toHaveCount(0);
  await select(page, "choose_item");
  await page.setViewportSize({ width: 390, height: 844 });
  for (let zoom = 100; zoom <= 175; zoom += 25) {
    if (zoom !== 100) await button(page, "Zoom in").click();
    await expectSeparateRows(page, ".live", ".mc-viewport", ".scene-controls");
    await expectCountsInsideIcons(page);
  }
  const last = page.locator(".mc-slot").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await button(page, "Reset preview").click();
  await expect(page.locator(".mc-window")).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".mc-window")).toBeInViewport({ ratio: 0.99 });
  await expectCountsInsideIcons(page);
});

test("chat keeps ten complete icons on each side of the level at every zoom", async ({ page }) => {
  await select(page, "enter_reason");
  await page.setViewportSize({ width: 430, height: 725 });
  await expect(page.locator(".mc-level")).toHaveText("24");
  await expect
    .poll(() =>
      page.locator(".mc-chat").evaluate((chat) => {
        const box = chat.getBoundingClientRect();
        const crosshair = chat.querySelector(".mc-crosshair")!.getBoundingClientRect();
        const scale = chat.querySelector(".mc-hotbar")!.getBoundingClientRect().width / 182;
        return Math.abs(crosshair.bottom - 7.5 * scale - (box.top + box.height / 2));
      }),
    )
    .toBeLessThan(1);

  for (let i = 0; i < 2; i++) await button(page, "Zoom out").click();
  for (let zoom = 50; zoom <= 175; zoom += 25) {
    if (zoom === 175) await page.setViewportSize({ width: 320, height: 568 });
    if (zoom > 50) await button(page, "Zoom in").click();
    await expect(button(page, zoom + "%")).toBeVisible();
    await expectSeparateRows(page, ".mc-chat-log", ".mc-level", ".mc-xp", ".mc-hotbar", ".mc-chat form");
    await expect(page.locator(".mc-hud")).toBeInViewport({ ratio: 0.99 });
    const meters = await page.locator(".mc-hud").evaluate((hud) => {
      const level = hud.querySelector(".mc-level")!.getBoundingClientRect();
      const bar = hud.querySelector(".mc-hotbar")!.getBoundingClientRect();
      const unit = bar.width / 182;
      return [".mc-hearts", ".mc-food"].map((selector, i) => {
        const meter = hud.querySelector(selector)!;
        const row = meter.getBoundingClientRect();
        return {
          icons: meter.children.length,
          width: Math.round(row.width / unit),
          clear: i ? row.left >= level.right : row.right <= level.left,
          complete: [...meter.children].every((sprite) => {
            const icon = sprite.getBoundingClientRect();
            const layers = getComputedStyle(sprite).backgroundRepeat.split(", ");
            return (
              Math.round(icon.width / unit) === 9 &&
              Math.round(icon.height / unit) === 9 &&
              layers.every((layer) => layer === "no-repeat")
            );
          }),
        };
      });
    });
    expect(meters).toEqual(Array(2).fill({ icons: 10, width: 81, clear: true, complete: true }));
  }
  // Changing only the GUI zoom must also restore the crosshair when there is room.
  await page.setViewportSize({ width: 430, height: 725 });
  await expect(page.locator(".mc-crosshair")).toBeHidden();
  await button(page, "175%").click();
  await expect(page.locator(".mc-crosshair")).toBeVisible();
});

test("preview layout separates the chat log, hotbar and answer at maximum zoom", async ({ page }) => {
  await select(page, "enter_reason");
  await editor(page, "Prompt text").fill("A long chat prompt. ".repeat(60));
  await page.setViewportSize({ width: 320, height: 568 });
  for (let i = 0; i < 3; i++) await button(page, "Zoom in").click();
  await expect(page.locator(".mc-hotbar")).toBeInViewport({ ratio: 0.99 });
  await editor(page, "Sample chat answer").fill("Test");
  await editor(page, "Sample chat answer").press("Enter");
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await expectSeparateRows(
      page,
      ".sample-result",
      ".mc-chat-log",
      ".mc-hud",
      ".mc-chat form",
      ".scene-controls",
    );
    await expect(page.locator(".mc-hotbar")).toBeInViewport({ ratio: 0.99 });
    await expectCountsInsideIcons(page);
  }
});

test("preview layout contains formatted dialog controls and keeps large quantities readable", async ({
  page,
}) => {
  await select(page, "create_warp");
  await button(page, "JSON").click();
  await editor(page, "Preset JSON").fill(
    JSON.stringify({
      ...templates.dialog,
      title: "Title ".repeat(80),
      base: {
        body: [64, 2147483647].map((amount) => ({ type: "item", material: "DIAMOND", amount })),
        inputs: [
          { input_type: "number", label: "<gold>Fee</gold> in <red>coins</red>" },
          { input_type: "choice", label: "Mode", constraints: ["Public", "Private"] },
        ],
      },
    }),
  );
  await button(page, "Apply JSON").click();
  await expectCountsInsideIcons(page);
  await expect(page.locator(".mc-stack").last()).toContainText("2147483647");
  await expect(page.locator(".mc-slider").getByText("coins", { exact: true })).toHaveCSS(
    "position",
    "static",
  );
  await page.setViewportSize({ width: 320, height: 568 });
  for (let i = 0; i < 3; i++) await button(page, "Zoom in").click();
  await button(page, "Create").click();
  await expectSeparateRows(
    page,
    ".sample-result",
    ".mc-dialog-title",
    ".mc-dialog-body",
    ".mc-footer",
    ".scene-controls",
  );
  await expect(page.locator(".mc-dialog-title")).toBeInViewport({ ratio: 0.99 });
  await expectCountsInsideIcons(page);
  expect(
    await page.locator(".mc-dialog-body").evaluate((body) => {
      const rect = body.getBoundingClientRect();
      return [...body.children]
        .filter((child) => {
          const r = child.getBoundingClientRect();
          return r.left < rect.left - 0.1 || r.right > rect.right + 0.1;
        })
        .map((child) => child.className);
    }),
  ).toEqual([]);
});

test("unscaled anvil geometry and game assets are present in the release", async ({ page }) => {
  await expect(page.locator(".mc-anvil")).toBeVisible();
  const metrics = await page.evaluate(async () => {
    await document.fonts.load('8px "Game"', "Rename Item");
    const game = document.querySelector<HTMLElement>(".minecraft")!;
    const frame = game.getBoundingClientRect();
    const ratio = frame.width / 176;
    const measure = (selector: string) => {
      const box = game.querySelector(selector)!.getBoundingClientRect();
      return [box.left - frame.left, box.top - frame.top, box.width, box.height].map((n) =>
        Math.round(n / ratio),
      );
    };
    // The atlas is named after its contents, so the preload has to follow the icons.
    const atlas = document.querySelector<HTMLLinkElement>("link[rel=preload][as=image]")!.href;
    const icons = getComputedStyle(game.querySelector(".mc-stack [aria-hidden]")!).backgroundImage;
    const resources = await Promise.all(
      [atlas, "/minecraft/anvil.png", "/minecraft/text_field.png"].map(async (file) => {
        const img = new Image();
        img.src = file;
        await img.decode();
        return img.naturalWidth;
      }),
    );
    return {
      height: Math.round(frame.height / ratio),
      font: document.fonts.check('8px "Game"'),
      left: measure("button[aria-label=Excalibur]"),
      right: measure("button[aria-label=Cancel]"),
      result: measure("button[aria-label=Paper]"),
      field: measure(".mc-anvil-field"),
      preloaded: icons === 'url("' + atlas + '")',
      resources,
    };
  });
  expect(metrics).toMatchObject({
    height: 166,
    font: true,
    left: [27, 47, 16, 16],
    right: [76, 47, 16, 16],
    result: [134, 47, 16, 16],
    field: [59, 20, 110, 16],
    preloaded: true,
  });
  expect(metrics.resources.every((n) => n > 0)).toBe(true);
});

test("dialog builder changes the sample, reorders inputs and exports action buttons", async ({
  page,
}, info) => {
  await select(page, "create_warp");
  await button(page, "Add input").click();
  await editor(page, "Label").fill("Destination");
  await page.getByRole("combobox", { name: "Input type" }).click();
  await page.getByRole("option", { name: "Choice" }).click();
  await editor(page, "Choices").fill("Hills\nRiver");
  await button(page, "Move up").click();
  await button(page, "Destination").click();
  await expect(button(page, "Destination")).toContainText("River");
  await page.getByRole("combobox", { name: "Layout" }).click();
  await page.getByRole("option", { name: "Action buttons" }).click();
  await button(page, "Add action").click();
  await editor(page, "Action label").fill("<aqua>Travel</aqua>");
  await editor(page, "Return value").fill("travel");
  await page.getByRole("switch", { name: "Use tab completion" }).click();
  await page.getByRole("switch", { name: "Use tab completion" }).click();
  await page.getByRole("combobox", { name: "Layout" }).click();
  await page.getByRole("option", { name: "Form with confirmation" }).click();
  await expect(button(page, "Destination")).toContainText("Hills");
  await expect(page.locator(".mc-dialog-body").getByRole("button").nth(1)).toHaveAccessibleName(
    "Destination",
  );
  await page.getByRole("combobox", { name: "Layout" }).click();
  await page.getByRole("option", { name: "Action buttons" }).click();
  await button(page.getByRole("main"), "Travel").click();
  await expect(sampleResult(page)).toContainText("Sample answer · travel");
  await button(page, "Export").click();
  await button(page, "Selected preset only").click();
  const result = await download(page, info, "actions.json");
  expect(result.prompts[0].dialog_type.actions[2].return).toBe("travel");
  expect(result.prompts[0].base.inputs).toBeUndefined();
});

test("type conversion preserves common behavior and undo restores the prior screen", async ({
  page,
}) => {
  await button(page, "Behavior").click();
  await editor(page, "Timeout").fill("25");
  await button(page, "General").click();
  await page.getByRole("combobox", { name: "Prompt type" }).click();
  await page.getByRole("option", { name: "Chat" }).click();
  await button(page, "Change type").click();
  await expect(editor(page, "Preset ID")).toHaveValue("rename_item");
  await expect(editor(page, "Prompt text")).toHaveValue("Excalibur");
  await button(page, "Behavior").click();
  await expect(editor(page, "Timeout")).toHaveValue("25");
  await button(page, "Undo").click();
  await expect(editor(page, "Sample anvil answer")).toHaveValue("Excalibur");
});

test("preset tags wait for stored settings before either copy action is available", async ({ page }) => {
  // Seed storage without opening Configuration so the browser can't reuse a cached module.
  await page.evaluate(
    (key) => localStorage.setItem(key, "Argument-Regex: '[.*?]'"),
    storageKey("config.yml"),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => sessionStorage.setItem("copied", text) },
    });
  });
  const copied = () => page.evaluate(() => sessionStorage.getItem("copied"));
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/ConfigStudio[^/]*\.(js|tsx)(\?.*)?$/, async (route) => {
    await pending;
    await route.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  const menu = page.getByRole("menuitem", { name: "Copy tag", exact: true });
  try {
    await expect(page.locator(".reference")).toBeVisible();
    await expect(page.locator(".reference code")).toHaveCount(0);
    await expect(button(page, "Copy preset tag")).toHaveCount(0);
    await button(page, "Options for enter_reason").click();
    await expect(menu).toBeDisabled();
    expect(await copied()).toBeNull();
  } finally {
    release();
  }
  await expect(menu).toBeEnabled();
  await menu.click();
  expect(await copied()).toBe("[@enter_reason]");
  await expect(page.locator(".reference code")).toHaveText("[@rename_item]");
  await button(page, "Copy preset tag").click();
  expect(await copied()).toBe("[@rename_item]");

  await button(page, "Configuration").click();
  await button(page, "Restore file defaults").click();
  await button(page, "Restore defaults").click();
  await button(page, "Presets").click();
  await page.reload();
  await expect(page.locator(".reference code")).toHaveText("<@rename_item>");
});

test("keyboard navigation and clipboard copy the actual preset tag", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Clipboard access uses Chromium's isolated context permission");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.keyboard.press("/");
  await editor(page, "Search presets").fill("trade");
  await editor(page, "Search presets").press("Enter");
  await expect(editor(page, "Preset ID")).toHaveValue("confirm_trade");
  await button(page, "Copy preset tag").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("<@confirm_trade>");
  await page.keyboard.press("Control+s");
  await expect(modal(page)).toContainText("Export presets");
});
