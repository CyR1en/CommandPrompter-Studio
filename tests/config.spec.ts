import { expect, test, type Page, type Locator, type TestInfo } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { filenames, sections } from "../src/config/fields";

const button = (p: Page | Locator, name: string) => p.getByRole("button", { name, exact: true });
const field = (p: Page | Locator, name: string) => p.getByLabel(name, { exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") list.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) =>
      console.error("Content policy blocked", event.violatedDirective, event.blockedURI),
    );
  });
  await page.goto("/studio/");
  await button(page, "Configuration").click();
  await expect(field(page, "Prompt prefix")).toBeVisible();
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

async function download(page: Page, info: TestInfo, filename: string) {
  const waiting = page.waitForEvent("download");
  await button(page, filename.endsWith(".zip") ? "Download ZIP" : "Download file").click();
  const file = await waiting;
  expect(file.suggestedFilename()).toBe(filename);
  const path = info.outputPath(filename);
  await file.saveAs(path);
  return readFileSync(path);
}

test("changes stay with the correct config and never replace the preset library", async ({
  page,
}, info) => {
  await button(page, "Presets").click();
  await button(page, "Load example presets").click();
  await button(page, "Configuration").click();
  const saved = () => page.evaluate(() => localStorage.getItem("cmdp.studio.v1"));
  const library = await saved();
  await field(page, "Prompt prefix").fill("<aqua>[Luna]</aqua> ");
  await expect(page.locator(".config-viewer .mc-chat-log")).toContainText("[Luna]");
  await field(page, "Prompt timeout").fill("120");
  await field(page, "Timeout warnings").fill("30, 10, 5");
  await field(page, "Timeout warnings").press("Enter");
  await field(page, "Cancel keyword").fill("exit");
  await field(page, "Sample chat answer").fill("exit");
  await field(page, "Sample chat answer").press("Enter");
  await expect(page.locator(".config-viewer [role=status]")).toHaveText("Cancelled");
  await button(page, "Anvil").click();
  await field(page, "Custom title").fill("Naming booth");
  await expect(page.locator(".config-viewer .mc-title").first()).toHaveText("Naming booth");
  await button(page, "Undo").click();
  await expect(field(page, "Custom title")).toHaveValue("");
  await button(page, "Redo").click();
  await page.getByRole("switch", { name: "Show cancel item" }).click();
  await button(page, "Result item material").click();
  await field(page, "Find a material").fill("amethyst shard");
  await button(page, "Amethyst Shard").click();
  await button(page.locator(".config-viewer"), "Amethyst Shard").click();
  await expect(page.locator(".config-viewer [role=status]")).toContainText("Enter a name");
  await button(page, "General").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("120");
  await button(page, "Undo").click();
  await expect(field(page, "Cancel keyword")).toHaveValue("cancel");
  await button(page, "Redo").click();
  await button(page, "Export").click();
  const config = parse((await download(page, info, "config.yml")).toString());
  expect(config["Prompt-Timeout"]).toBe(120);
  expect(config["Prompt-Timeout-Warnings"]).toEqual([30, 10, 5]);
  expect(config["Cancel-Keyword"]).toBe("exit");
  expect(config["Prompt-Prefix"]).toBe("<aqua>[Luna]</aqua> ");
  expect(config.AnvilGUI).toBeUndefined();
  await button(page, "Presets").click();
  await field(page, "Sample anvil answer").fill("Retained");
  await button(page, "Configuration").click();
  await button(page, "Anvil").click();
  await expect(field(page, "Custom title")).toHaveValue("Naming booth");
  await button(page, "Presets").click();
  await expect(field(page, "Sample anvil answer")).toHaveValue("Retained");
  await button(page, "Configuration").click();
  await page.reload();
  await expect(field(page, "Custom title")).toHaveValue("Naming booth");
  await button(page, "Export").click();
  const prompts = parse((await download(page, info, "prompt-config.yml")).toString());
  expect(prompts.AnvilGUI["Custom-Title"]).toBe("Naming booth");
  expect(prompts.AnvilGUI.ResultItem.Material).toBe("AMETHYST_SHARD");
  expect(prompts.AnvilGUI["Enable-Cancel-Item"]).toBe(true);
  expect(await saved()).toBe(library);
});

test("every item model can use a Minecraft item and the sign material offers only signs", async ({
  page,
}, info) => {
  for (const { label, groups } of sections) {
    const models = groups.flatMap((group) => group.fields).filter(({ kind }) => kind === "model");
    if (!models.length) continue;
    await button(page, label).click();
    await expect(page.getByRole("button", { name: /^Choose an item for / })).toHaveCount(models.length);
  }
  await button(page, "Item picker").click();
  await button(page, "Choose an item for Cancel model").click();
  await field(page, "Find a material").fill("red dye");
  await field(page, "Find a material").press("Enter");
  await expect(field(page, "Cancel model")).toHaveValue("minecraft:red_dye");
  await expect(button(page, "Choose an item for Cancel model")).toBeFocused();
  await button(page, "Choose an item for Next model").click();
  await field(page, "Find a material").fill("poplar sign");
  await button(page, "Poplar Sign, 26.3+").click();
  await expect(page.locator('[id="config-ItemUI.Next.Item-Model"]')).toContainText("26.3+");
  await button(page, "Reset Next model").click();
  await expect(field(page, "Next model")).toHaveValue("");

  await button(page, "Sign").click();
  const sign = button(page, "Sign material");
  await expect(sign).toHaveText("Oak Sign");
  await sign.click();
  const choices = page.locator(".material-grid button");
  await expect(button(page.locator(".material-grid"), "Oak Sign")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const choice of await choices.all())
    await expect(choice).toHaveAttribute("aria-label", / Sign(, 26\.3\+)?$/);
  await button(page, "Cherry Sign").click();
  await expect(sign).toHaveText("Cherry Sign");
  await button(page, "Export").click();
  const saved = parse((await download(page, info, "prompt-config.yml")).toString());
  expect(saved.SignUI.Material).toBe("CHERRY_SIGN");
  expect(saved.ItemUI.Cancel["Item-Model"]).toBe("minecraft:red_dye");
  expect(saved.ItemUI.Next["Item-Model"]).toBe("");
});

test("the YAML editor protects drafts, keeps unknown keys and comments and directs invalid exports to the field", async ({
  page,
}, info) => {
  await button(page, "YAML").click();
  const code = field(page, "Configuration YAML");
  async function replace(text: string) {
    await code.focus();
    await code.press("ControlOrMeta+a");
    await page.keyboard.insertText(text);
  }
  await replace("Prompt-Timeout: 20\nPrompt-Timeout: 40");
  await button(page, "Apply YAML").click();
  await expect(page.getByRole("alert")).toContainText("Line 2");
  await expect(code).toBeFocused();
  await expect(code.locator(".cm-activeLine")).toHaveText("Prompt-Timeout: 40");
  await expect(button(page, "Presets")).toBeDisabled();
  await expect(button(page, "Export")).toBeDisabled();
  await replace("PlayerUI: { Size: 27 }");
  await button(page, "Apply YAML").click();
  await expect(page.getByRole("alert")).toContainText("prompt-config.yml");
  await button(page, "Discard edits").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("300");
  await button(page, "YAML").click();
  await replace("# my note\nPrompt-Timeout: 7000 # server note\nAddon:\n  Custom: exact\n");
  await button(page, "Apply YAML").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("7000");
  await button(page, "Anvil").click();
  await button(page, "Export").click();
  await expect(button(page, "Download file")).toBeEnabled();
  await button(dialog(page), "Both files").click();
  await expect(button(page, "Download ZIP")).toBeDisabled();
  await dialog(page)
    .getByRole("button", { name: /Prompt-Timeout/ })
    .click();
  await expect(field(page, "Prompt timeout")).toBeFocused();
  await field(page, "Prompt timeout").fill("60");
  await page.keyboard.press("Control+s");
  const text = (await download(page, info, "config.yml")).toString();
  expect(text).toContain("# my note");
  expect(text).toContain("Prompt-Timeout: 60 # server note");
  expect(parse(text)).toEqual({ "Prompt-Timeout": 60, Addon: { Custom: "exact" } });
  await button(page, "Reset Prompt timeout").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("300");
  await button(page, "Undo").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("60");
  await button(page, "Restore file defaults").click();
  await button(page, "Restore defaults").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("300");
  await button(page, "Undo").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("60");
});

test("one or two local files can be reviewed, imported, undone and exported together", async ({
  page,
}, info) => {
  await page.keyboard.press("Control+o");
  await field(page, "Paste YAML").fill("not: a configuration");
  await expect(dialog(page).getByRole("alert")).toContainText("No CommandPrompter settings");
  await expect(button(page, "Import configuration")).toBeDisabled();
  await field(page, "Paste YAML").fill("SignUI: {Material: CHERRY_SIGN}");
  await button(page, "Replace prompt-config.yml").click();
  await expect(button(page, "Sign")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".config-viewer .mc-sign-board")).toHaveCSS(
    "background-image",
    /cherry\.png/,
  );
  await button(page, "Import").click();
  const input = dialog(page).locator("input[type=file]");
  const general = {
    name: "general.yml",
    mimeType: "text/yaml",
    buffer: Buffer.from("Prompt-Timeout: 110\n"),
  };
  const prompt = {
    name: "ui.yml",
    mimeType: "text/yaml",
    buffer: Buffer.from("SignUI:\n  Material: SPRUCE_SIGN\n  Input-Field-Location: top\n"),
  };
  await input.setInputFiles([general, general]);
  await expect(dialog(page).getByRole("alert")).toContainText("one copy");
  await input.setInputFiles([prompt, general]);
  await button(page, "Replace both files").click();
  const board = page.locator(".config-viewer .mc-sign-board");
  await expect(board).toHaveCSS("background-image", /spruce\.png/);
  await expect(field(page, "Sample sign line 2")).toHaveValue("Name your home");
  await button(page, "Undo").click();
  await expect(board).toHaveCSS("background-image", /cherry\.png/);
  await button(page, "Redo").click();
  await button(page, "Export").click();
  await button(dialog(page), "Both files").click();
  const zip = unzipSync(await download(page, info, "commandprompter-config.zip"));
  expect(Object.keys(zip)).toEqual([...filenames]);
  expect(strFromU8(zip["config.yml"])).toBe(general.buffer.toString());
  expect(strFromU8(zip["prompt-config.yml"])).toBe(prompt.buffer.toString());
  for (const file of filenames) writeFileSync(info.outputPath(file), zip[file]);
  await button(page, "General").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("110");
  await button(page, "Undo").click();
  await expect(field(page, "Prompt timeout")).toHaveValue("300");
});

test("search finds nested settings, the visual editor catches conflicts and the preview responds", async ({
  page,
}) => {
  await page.keyboard.press("/");
  const search = field(page, "Search settings");
  await expect(search).toBeFocused();
  await search.fill("DialogUI.Defaults.Number.Step");
  await search.press("Enter");
  await expect(field(page, "Step")).toBeFocused();
  await field(page, "Step").fill("2.5");
  await expect(page.locator(".config-viewer input[type=range]")).toHaveAttribute("step", "2.5");
  await button(page, "Confirmation").click();
  await field(page, "Confirm item slot").fill("13");
  await expect(page.locator(".config-setting .field-error").first()).toContainText("different slot");
  await button(page, "Export").click();
  await expect(button(page, "Download file")).toBeDisabled();
  await button(page, "Close").click();
  await button(page, "Reset Confirm item slot").click();
  await expect(page.locator(".file-overview")).toContainText("Checks passed");
  await button(page, "Player picker").click();
  await field(page, "Inventory size").click();
  await page.getByRole("option", { name: /27 slots/ }).click();
  await expect(page.locator(".config-viewer .mc-window")).toHaveCSS("height", "168px");
  await field(page, "Custom title").fill("Travel together");
  await expect(page.locator(".config-viewer .mc-title").first()).toHaveText("Travel together");
  await button(page, "Player search").click();
  await field(page, "Search title").fill("Find someone");
  await button(page, "Player picker").click();
  await page
    .locator(".config-viewer")
    .getByRole("button", { name: /Search/ })
    .click();
  await expect(page.locator(".config-viewer .mc-title").first()).toHaveText("Find someone");
  await field(page, "Sample anvil answer").fill("Alex");
  await button(page, "Full screen").click();
  await expect(field(dialog(page), "Sample anvil answer")).toHaveValue("Alex");
  await button(page, "Exit full screen").click();
  await field(page, "Sample anvil answer").press("Enter");
  await expect(button(page, "Alex")).toBeVisible();
  await expect(button(page, "Steve")).toHaveCount(0);
});

test("bare YAML list keys can be edited from defaults without changing sibling lists", async ({
  page,
}, info) => {
  await button(page, "Import").click();
  await field(page, "Paste YAML").fill(
    "{Ignored-Commands, Allowed-Commands-In-Prompt, Prompt-Timeout-Warnings}",
  );
  await button(page, "Replace config.yml").click();
  await button(page, "Commands").click();
  const ignored = page.locator('[id="config-Ignored-Commands"]');
  const allowed = page.locator('[id="config-Allowed-Commands-In-Prompt"]');
  await field(page, "Ignored commands").fill("help");
  await field(page, "Ignored commands").press("Enter");
  await expect(button(ignored, "Remove help")).toBeVisible();
  await button(allowed, "Remove sampleCommand").click();
  await expect(button(allowed, "Remove sampleCommand")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(button(allowed, "Remove sampleCommand")).toBeVisible();
  await button(page, "Redo").click();
  await button(page, "General").click();
  await field(page, "Timeout warnings").fill("15");
  await field(page, "Timeout warnings").press("Enter");
  await button(page, "Export").click();
  expect(parse((await download(page, info, "config.yml")).toString())).toEqual({
    "Ignored-Commands": ["sampleCommand", "sampleCommand2", "help"],
    "Allowed-Commands-In-Prompt": ["sampleCommand2"],
    "Prompt-Timeout-Warnings": [15],
  });
});

test("pasting a list respects selections and the insertion point", async ({ page }, info) => {
  const warnings = field(page, "Timeout warnings");
  const source = field(page, "Prompt prefix");
  async function paste(draft: string, start: number, end: number, text: string) {
    // Use a real paste. Firefox discards clipboard data passed to a synthetic ClipboardEvent.
    await source.fill(text);
    await source.selectText();
    await source.press("ControlOrMeta+c");
    await warnings.fill(draft);
    await warnings.evaluate(
      (input: HTMLInputElement, { start, end }) => input.setSelectionRange(start, end),
      { start, end },
    );
    await warnings.press("ControlOrMeta+v");
    await expect(warnings).toHaveValue("");
  }
  await paste("1990", 1, 3, "2,3");
  await expect(button(page, "Remove 12")).toBeVisible();
  await paste("45", 1, 1, "8\n2");
  await paste("9999", 0, 4, "6, 4");
  await button(page, "Export").click();
  const general = parse((await download(page, info, "config.yml")).toString());
  expect(general["Prompt-Timeout-Warnings"]).toEqual([12, 30, 48, 25, 6, 4]);
});

test("collection errors stay with the right names and fields as validators change", async ({ page }) => {
  await button(page, "Import").click();
  await field(page, "Paste YAML").fill(
    "Input-Validation:\n  rule.one: {}\n  rule.two: {Alias: v2, Regex: '.*'}\nscreen-mappings: {rule.one: INVALID}",
  );
  await button(page, "Replace prompt-config.yml").click();
  await button(page, "Input validation").click();
  const first = page.locator('[id="entry-rule.one"] .field-error');
  const second = page.locator('[id="entry-rule.two"] .field-error');
  await expect(first).toHaveText(["Enter an alias.", "Add a regex, expression or online player check."]);
  await expect(second).toHaveCount(0);
  await field(page, "rule.one alias").fill("v2");
  await expect(first).toHaveCount(1);
  await expect(second).toContainText("already uses");
  await button(page, "Screen mappings").click();
  await expect(first).toHaveText("Select a built-in screen.");
});

test("permission groups, mappings and validators support add, rename, check and remove", async ({
  page,
}, info) => {
  await button(page, "Permissions").click();
  await button(page, "Add group").click();
  await field(dialog(page), "Name").fill("build.mod");
  await button(dialog(page), "Add group").click();
  await field(page, "build.mod permissions").fill("world.build");
  await field(page, "build.mod permissions").press("Enter");
  await button(page, "Delete GAMEMODE").click();
  await button(dialog(page), "Delete").click();
  await button(page, "Screen mappings").click();
  await button(page, "Add mapping").click();
  const prefix = field(dialog(page), "Tag prefix");
  await prefix.fill("D");
  await expect(button(dialog(page), "Add mapping")).toBeDisabled();
  await prefix.fill("ask");
  await button(dialog(page), "Add mapping").click();
  await field(page, "ask screen").click();
  await page.getByRole("option", { name: "Dialog", exact: true }).click();
  await button(page, "Rename ask").click();
  await field(dialog(page), "Tag prefix").fill("form");
  await button(dialog(page), "Rename").click();
  await button(page, "Input validation").click();
  await button(page, "Add validator").click();
  await field(dialog(page), "Name").fill("Builder");
  await button(dialog(page), "Add validator").click();
  await field(page, "Builder alias").fill("is");
  await field(page, "Builder regex").fill("^[a-z]+$");
  await expect(page.locator(".config-entry .field-error")).toContainText("already uses");
  await field(page, "Builder alias").fill("builder");
  await field(page, "Builder online player").click();
  const expression = "// Keep the next line executable\n1 + 1 === 2";
  await field(page, "Builder expression").fill(expression);
  await expect(field(page, "Builder expression")).toHaveValue(expression);
  await field(page, "Search settings").fill("world.build");
  await field(page, "Search settings").press("Enter");
  await expect(field(page, "build.mod permissions")).toBeFocused();
  await field(page, "Search settings").fill("builder");
  await field(page, "Search settings").press("Enter");
  await expect(field(page, "Builder alias")).toBeFocused();
  await button(page, "Export").click();
  await button(dialog(page), "Both files").click();
  const zip = unzipSync(await download(page, info, "commandprompter-config.zip"));
  const general = parse(strFromU8(zip["config.yml"]));
  const prompts = parse(strFromU8(zip["prompt-config.yml"]));
  expect(general["Permission-Attachment"].Permissions).toEqual({ "build.mod": ["world.build"] });
  expect(prompts["screen-mappings"]).toEqual({ form: "DIALOG" });
  expect(prompts["Input-Validation"].Builder).toMatchObject({
    Alias: "builder",
    Regex: "^[a-z]+$",
    "Online-Player": true,
    "JS-Expression": expression,
  });
  for (const file of filenames) writeFileSync(info.outputPath(file), zip[file]);
});

test("mobile configuration switcher, drawer, YAML actions and both downloads stay reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "prompt-config.yml").click();
  await button(page, "Browse settings").click();
  await button(dialog(page), "Anvil").click();
  await field(page, "Custom title").fill("Mobile");
  await button(page, "YAML").click();
  await expect(page.locator(".cm-activeLine")).toContainText("Enable-Title");
  await expect(page.locator(".cm-activeLine")).toBeInViewport();
  for (const width of [280, 320, 346, 375, 390, 430, 480, 561, 670, 768, 1024, 1081]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0);
    await expect(button(page, "Apply YAML")).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(button(page, "Apply YAML")).toBeInViewport({ ratio: 1 });
  await button(page, "Dismiss storage notice").click();
  await expect(button(page, "Apply YAML")).toBeInViewport({ ratio: 1 });
  await button(page, "Back to visual").click();
  await expect(field(page, "Custom title")).toHaveValue("Mobile");
  await button(page, "Export").click();
  await expect(dialog(page)).toHaveJSProperty("scrollLeft", 0);
  await expect(button(page, "Download file")).toBeVisible();
  await button(page, "Both files").click();
  await expect(button(page, "Download ZIP")).toBeInViewport();
});

test("local configuration informs preset samples and tags without rewriting preset data", async ({
  page,
}) => {
  await button(page, "Import").click();
  await dialog(page)
    .locator("input[type=file]")
    .setInputFiles([
      {
        name: "config.yml",
        mimeType: "text/yaml",
        buffer: Buffer.from(
          "Syntax: {Prompt: {Open: '[', Close: ']'}}\nPrompt-Prefix: 'Studio · '\nMax-Answer-Length: 6\nCancel-Keyword: quit\n",
        ),
      },
      {
        name: "prompt-config.yml",
        mimeType: "text/yaml",
        buffer: Buffer.from(
          "AnvilGUI: {Custom-Title: Custom, ResultItem: {Material: AMETHYST_SHARD}}\nSignUI: {Material: CHERRY_SIGN}\nPlayerUI: {Size: 27}\nInput-Validation: {Test: {Alias: test, Regex: '.*'}}\n",
        ),
      },
    ]);
  await button(page, "Replace both files").click();
  await button(page, "Presets").click();
  await button(page, "Load example presets").click();
  await expect(page.locator(".reference code")).toHaveText("[@rename_item]");
  await expect(button(page.locator(".stage"), "Amethyst Shard")).toBeVisible();
  await expect(page.locator(".stage .mc-title").first()).not.toContainText("Custom");
  await button(page, "Behavior").click();
  await expect(page.locator(".inspector datalist option")).toHaveAttribute("value", "test");
  await button(page, "Select enter_reason").click();
  await expect(page.locator(".stage .mc-chat-log")).toContainText("Studio ·");
  const answer = field(page, "Sample chat answer");
  await answer.fill("quit");
  await answer.press("Enter");
  await expect(page.locator(".sample-result")).toContainText("Cancelled");
  await answer.fill("too long");
  await answer.press("Enter");
  await expect(page.locator(".sample-result")).toContainText("6 characters");
  await button(page, "Select set_home").click();
  await expect(page.locator(".mc-sign-board")).toHaveCSS("background-image", /cherry\.png/);
  await button(page, "Select select_player").click();
  await expect(page.locator(".mc-window")).toHaveCSS("height", "168px");
  await page.reload();
  await expect(page.locator(".reference code")).toHaveText("[@select_player]");
  await expect(page.locator(".mc-window")).toHaveCSS("height", "168px");
});

test("a failed prompt-config save warns across workspaces until the file saves again", async ({
  page,
}) => {
  const notice = page.getByRole("complementary", { name: "Browser storage" });
  await button(page, "Dismiss storage notice").click();
  await button(page, "Anvil").click();
  await page.evaluate(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith(".prompt-config.yml")) {
        Storage.prototype.setItem = store;
        throw new DOMException("No space", "QuotaExceededError");
      }
      store.call(this, key, value);
    };
  });
  await field(page, "Custom title").fill("Unsaved");
  await expect(notice).toContainText("Export");
  await button(page, "General").click();
  await field(page, "Prompt timeout").fill("90");
  await expect(notice).toContainText("Export");
  await button(page, "Presets").click();
  await expect(notice).toContainText("Export");
  await button(page, "Configuration").click();
  await button(page, "Anvil").click();
  await field(page, "Custom title").fill("Recovered");
  await expect(notice).toHaveCount(0);
  await expect(page.locator(".file-overview")).toContainText("Changes stay in this browser");
});

test("a blocked local save keeps the edit downloadable and a file-size error leaves the editor intact", async ({
  page,
}, info) => {
  await page.evaluate(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith(".config.yml")) throw new DOMException("No space", "QuotaExceededError");
      store.call(this, key, value);
    };
  });
  await field(page, "Prompt timeout").fill("90");
  await expect(page.locator(".file-overview")).toContainText("Storage unavailable");
  await expect(page.getByRole("complementary", { name: "Browser storage" })).toContainText("Export");
  await button(page, "Import").click();
  await dialog(page)
    .locator("input[type=file]")
    .setInputFiles({ name: "config.yml", mimeType: "text/yaml", buffer: Buffer.alloc(1024 * 1024 + 1) });
  await expect(dialog(page).getByRole("alert")).toContainText("1 MiB");
  await button(dialog(page), "Cancel").click();
  await field(page, "Timeout warnings").fill("15");
  await page.keyboard.press("Control+s");
  const config = parse((await download(page, info, "config.yml")).toString());
  expect(config["Prompt-Timeout"]).toBe(90);
  expect(config["Prompt-Timeout-Warnings"]).toEqual([15]);
});
