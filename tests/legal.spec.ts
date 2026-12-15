import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const legal = (page: Page) => page.getByRole("link", { name: /Privacy & terms/ });
const notice = (page: Page) => page.getByRole("complementary", { name: "Browser storage" });
const warnsBeforeLeaving = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
function blockStorage() {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get() {
      throw new DOMException("Storage blocked", "SecurityError");
    },
  });
}
const startBlank = async (page: Page) => {
  await button(page, "CommandPrompter workspace options").click();
  await page.getByRole("menuitem", { name: "New blank library" }).click();
  await button(page, "Start blank").click();
};
const failPresetWrites = (page: Page) =>
  page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "cmdp.studio.v1" && !value.includes("Recovered")) {
        throw new DOMException("No space", "QuotaExceededError");
      }
      save.call(this, key, value);
    };
  });

test.describe("public legal page", () => {
  test.use({ javaScriptEnabled: false });

  test("both policies have shareable links that work without the editor", async ({ page, context }) => {
    const response = await page.goto("/legal#privacy");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL("/legal/#privacy");
    await expect(page).toHaveTitle(/Privacy Policy and Terms of Service/);
    await expect(page.getByRole("link", { name: "privacy@cyr1en.dev" })).toHaveAttribute(
      "href",
      "mailto:privacy@cyr1en.dev",
    );
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeInViewport();
    const nav = page.getByRole("navigation", { name: "On this page" });
    await nav.getByRole("link", { name: "Terms of Service" }).click();
    await expect(page).toHaveURL("/legal/#terms");
    await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeInViewport();
    const reader = await context.newPage();
    await reader.goto(page.url());
    await expect(reader.getByRole("heading", { name: "Terms of Service" })).toBeInViewport();
    await reader.close();
    await nav.getByRole("link", { name: "Privacy Policy" }).click();
    await expect(page).toHaveURL("/legal/#privacy");
    await expect(page.getByRole("link", { name: "Open Studio" })).toHaveAttribute("href", "/studio/");
  });
});

test("the storage notice allows editing and remembers dismissal across workspaces", async ({ page }) => {
  await page.goto("/studio/");
  await expect(notice(page)).toBeInViewport();
  await expect(notice(page).getByRole("link")).toHaveAttribute("href", "/legal/#storage");
  await button(page, "Load example presets").click();
  await page.getByLabel("Window title", { exact: true }).fill("Local before dismissal");
  await button(page, "Configuration").click();
  await expect(notice(page)).toBeVisible();
  await button(page, "Dismiss storage notice").press("Enter");
  await expect(notice(page)).toHaveCount(0);
  await button(page, "Presets").click();
  await expect(notice(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Window title", { exact: true })).toHaveValue("Local before dismissal");
  await expect(notice(page)).toHaveCount(0);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(notice(page)).toBeVisible();
});

test("blocked storage leaves the notice dismissible and the editor usable", async ({ page }) => {
  await page.addInitScript(blockStorage);
  await page.goto("/studio/");
  await expect(notice(page)).toContainText("unavailable");
  expect(await warnsBeforeLeaving(page)).toBe(false);
  await button(page, "Dismiss storage notice").click();
  await button(page, "Load example presets").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await button(page, "Undo").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await button(page, "Configuration").click();
  await expect(notice(page)).toHaveCount(0);
  await page.getByLabel("Prompt prefix", { exact: true }).fill("Still editable");
  await expect(notice(page)).toContainText("config.yml");
  await button(page, "Dismiss storage notice").click();
  await expect(notice(page)).toHaveCount(0);
  await expect(button(page, "Export")).toBeEnabled();
});

test("deleting the only unsaved preset restores a clean blank library with storage blocked", async ({
  page,
}) => {
  await page.addInitScript(blockStorage);
  await page.goto("/studio/");
  await button(page, "New preset").click();
  await page.getByLabel("Preset ID", { exact: true }).fill("temporary");
  await button(page, "Create preset").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await button(page, "Options for temporary").first().click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await button(page, "Delete").click();
  await expect(page.getByRole("heading", { name: "Create your first preset" })).toBeVisible();
  expect(await warnsBeforeLeaving(page)).toBe(false);
  await button(page, "Undo").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await button(page, "Redo").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
});

test("clearing metadata from a saved empty library still needs an exit warning", async ({ page }) => {
  await page.goto("/legal/");
  await page.evaluate(() => {
    const doc = { prompts: [], post_commands: [], approval_gates: [] };
    localStorage.setItem("cmdp.studio.v1", JSON.stringify({ version: 2, doc, index: 0 }));
  });
  await page.goto("/studio/");
  await expect(page.getByRole("heading", { name: "Create your first preset" })).toBeVisible();
  await page.evaluate(blockStorage);
  await startBlank(page);
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await button(page, "Undo").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
});

test("a failed selection save only warns on exit if the preset data changed", async ({ page }) => {
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("cmdp.studio.v1")))
    .toContain("rename_item");
  await failPresetWrites(page);
  await button(page, "Select enter_reason").click();
  await expect(notice(page)).toContainText("unavailable");
  expect(await warnsBeforeLeaving(page)).toBe(false);
  await button(page, "Select rename_item").click();
  const title = page.getByLabel("Window title", { exact: true });
  await title.fill("Unsaved");
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await button(page, "Undo").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await button(page, "Redo").click();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await title.fill("Recovered");
  await expect(page.locator(".save-state:visible")).toContainText("Saved");
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
});

test("a failed selection save checks the library currently stored by other tabs", async ({
  page,
  context,
}) => {
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await page.getByLabel("Window title", { exact: true }).fill("First tab");
  const other = await context.newPage();
  await other.goto("/studio/");
  const title = other.getByLabel("Window title", { exact: true });
  await expect(title).toHaveValue("First tab");
  await title.fill("Second tab");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("cmdp.studio.v1")))
    .toContain("Second tab");
  await failPresetWrites(page);
  await button(page, "Select enter_reason").click();
  await expect(notice(page)).toContainText("unavailable");
  expect(await warnsBeforeLeaving(page)).toBe(true);
  await title.fill("First tab");
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await other.evaluate(() => localStorage.clear());
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  await button(page, "Select rename_item").click();
  await expect(page.getByLabel("Window title", { exact: true })).toHaveValue("First tab");
});

test("clearing a loaded library warns on exit if storage can no longer be read", async ({ page }) => {
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await page.getByLabel("Window title", { exact: true }).fill("Keep this copy");
  await page.reload();
  const title = page.getByLabel("Window title", { exact: true });
  await expect(title).toHaveValue("Keep this copy");
  const original = await page.evaluateHandle(() => localStorage);
  await page.evaluate(blockStorage);
  await startBlank(page);
  await expect(notice(page)).toContainText("unavailable");
  expect(await warnsBeforeLeaving(page)).toBe(true);
  await original.evaluate((storage) => {
    Object.defineProperty(window, "localStorage", { value: storage });
  });
  await button(page, "Undo").click();
  await expect(title).toHaveValue("Keep this copy");
  await expect(page.locator(".save-state:visible")).toContainText("Saved");
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
});

test("a missing key confirms a blank library but malformed storage leaves it unverified", async ({
  page,
  context,
}) => {
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await failPresetWrites(page);
  await startBlank(page);
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
  const other = await context.newPage();
  await other.goto("/legal/");
  await other.evaluate(() => localStorage.removeItem("cmdp.studio.v1"));
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await other.evaluate(() => localStorage.setItem("cmdp.studio.v1", "{"));
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(true);
});

test("failed writes keep checking storage without parsing the same library per keystroke", async ({
  page,
}) => {
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  const title = page.getByLabel("Window title", { exact: true });
  await title.fill("Saved title");
  await failPresetWrites(page);
  const counts = await page.evaluateHandle(() => {
    const key = "cmdp.studio.v1";
    const saved = localStorage.getItem(key);
    const counts = { reads: 0, parses: 0 };
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key) counts.reads++;
      return read.call(this, name);
    };
    JSON.parse = new Proxy(JSON.parse, {
      apply(parse, receiver, args) {
        if (args[0] === saved) counts.parses++;
        return Reflect.apply(parse, receiver, args);
      },
    });
    return counts;
  });
  await title.press("End");
  await title.pressSequentially("12345");
  await expect(notice(page)).toContainText("unavailable");
  const { reads, parses } = await counts.jsonValue();
  expect(reads).toBeGreaterThanOrEqual(5);
  expect(parses).toBeLessThanOrEqual(1);
  expect(await warnsBeforeLeaving(page)).toBe(true);
});

test("dismissing a YAML warning does not hide a later save failure in another file", async ({
  page,
}) => {
  await page.goto("/studio/");
  await button(page, "Load example presets").click();
  await button(page, "Configuration").click();
  await page.evaluate(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key.startsWith("cmdp.studio.v1") && !value.includes("Recovered")) {
        throw new DOMException("No space", "QuotaExceededError");
      }
      store.call(this, key, value);
    };
  });
  await page.getByLabel("Prompt prefix", { exact: true }).fill("Unsaved settings");
  await expect(notice(page)).toContainText("Export");
  await button(page, "Dismiss storage notice").click();
  await button(page, "Presets").click();
  const title = page.getByLabel("Window title", { exact: true });
  await title.fill("Unsaved presets");
  await expect(notice(page)).toContainText("presets.json");
  await expect(notice(page)).toContainText("config.yml");
  await button(page, "Dismiss storage notice").click();
  await title.fill("Recovered");
  await expect(page.locator(".save-state:visible")).toContainText("Saved");
  await expect(notice(page)).toHaveCount(0);
  await title.fill("Another failure");
  await expect(notice(page)).toContainText("presets.json");
  await button(page, "Dismiss storage notice").click();
  await button(page, "Configuration").click();
  await button(page, "Anvil").click();
  await page.getByLabel("Custom title", { exact: true }).fill("Prompt settings");
  await expect(notice(page)).toContainText("prompt-config.yml");
});

test("reading the policy leaves editor storage and pairing alone", async ({ page }) => {
  const connections: string[] = [];
  page.on("websocket", (socket) => connections.push(socket.url()));
  await page.goto("/legal/#live=" + "a".repeat(32));
  await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  expect(connections).toEqual([]);
});

test("workspace menu opens policies by keyboard without disturbing a draft", async ({ page }) => {
  await page.goto("/studio/");
  await expect(legal(page)).toBeInViewport();
  await button(page, "Load example presets").click();
  await button(page, "JSON").click();
  const draft = page.getByLabel("Preset JSON", { exact: true });
  await draft.fill('{"id":"unfinished"');
  await expect(button(page, "Export")).toBeDisabled();
  await button(page, "CommandPrompter workspace options").press("Enter");
  await expect(page.getByRole("menuitem", { name: "New blank library" })).toHaveCount(0);
  const privacy = page.getByRole("menuitem", { name: /Privacy Policy/ });
  await expect(privacy).toHaveAttribute("href", "/legal/#privacy");
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: /Terms of Service/ })).toBeFocused();
  const opened = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  const policy = await opened;
  await expect(policy).toHaveURL("/legal/#terms");
  await expect(policy.getByRole("heading", { name: "Terms of Service" })).toBeInViewport();
  expect(await policy.evaluate(() => window.opener === null)).toBe(true);
  await policy.close();
  await expect(draft).toContainText("unfinished");
  await button(page, "Discard edits").click();
  await button(page, "Configuration").click();
  await expect(legal(page)).toBeInViewport();
});

test.describe("touch navigation", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } });

  test("enlarged text keeps shared headings clear of the header", async ({ page }) => {
    await page.goto("/legal/");
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = "200%";
      await document.fonts.ready;
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole("navigation").getByRole("link", { name: "Terms of Service" }).tap();
    const terms = page.getByRole("heading", { name: "Terms of Service" });
    await expect(terms).toBeInViewport({ ratio: 1 });
    const headerBottom = await page
      .getByRole("banner")
      .evaluate((el) => el.getBoundingClientRect().bottom);
    expect(await terms.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
      headerBottom,
    );
  });

  test("both drawers and the pairing dialog link to the legal page", async ({ page }) => {
    await page.goto("/studio/");
    await expect(button(page, "Dismiss storage notice")).toBeInViewport({ ratio: 1 });
    await button(page, "Browse presets").tap();
    await expect(legal(page)).toBeInViewport();
    await expect(legal(page)).toHaveAttribute("href", "/legal/");
    await button(page, "Close presets").tap();
    await button(page, "Connect server").tap();
    await expect(page.getByRole("checkbox", { name: "I agree to the Terms of Service" })).toBeInViewport(
      { ratio: 1 },
    );
    await expect(button(page, "Continue")).toBeInViewport({ ratio: 1 });
    const opened = page.waitForEvent("popup");
    await page.getByRole("link", { name: /Pairing & privacy/ }).tap();
    const policy = await opened;
    await expect(policy).toHaveURL("/legal/#pairing");
    await expect(policy.getByRole("heading", { name: "Server pairing" })).toBeInViewport();
    for (const width of [280, 320, 390, 768]) {
      await policy.setViewportSize({ width, height: 640 });
      expect(await policy.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }
    await policy.close();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(button(page, "Continue")).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 320, height: 568 });
    await button(page, "Cancel").tap();
    await button(page, "Configuration").tap();
    await button(page, "Browse settings").tap();
    await expect(legal(page)).toBeInViewport();
    await expect(legal(page)).toHaveAttribute("href", "/legal/");
  });
});
