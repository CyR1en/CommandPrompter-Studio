import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bootPaper } from "./paper";

test.use({ trace: "off", screenshot: "off" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const modal = (page: Page) => page.getByRole("dialog");
const local = (page: Page) => page.evaluate(() => localStorage.getItem("cmdp.studio.v1"));

async function agreeAndContinue(page: Page) {
  const terms = modal(page).getByRole("checkbox", { name: "I agree to the Terms of Service" });
  await expect(terms).not.toBeChecked();
  await expect(button(page, "Continue")).toBeDisabled();
  await terms.check();
  await button(page, "Continue").click();
}

test("opening, changing or pasting an invitation waits for agreement before contacting the relay", async ({
  page,
}) => {
  let connections = 0;
  await page.routeWebSocket("**/live/v1/browser", (socket) => {
    connections++;
    socket.onMessage(() => socket.close({ code: 4404 }));
  });
  const token = "a".repeat(32);
  const terms = modal(page).getByRole("checkbox", { name: "I agree to the Terms of Service" });
  await page.goto("/#live=" + token);
  await expect(page).toHaveURL("/studio/");
  await expect(modal(page)).toContainText("one-time link is ready");
  await expect(modal(page)).not.toContainText(token);
  await expect(button(page, "Continue")).toBeDisabled();
  const opened = page.waitForEvent("popup");
  await modal(page)
    .getByRole("link", { name: /Terms of Service/ })
    .click();
  const policy = await opened;
  await expect(policy).toHaveURL("/legal/#terms");
  expect(await policy.evaluate(() => document.referrer)).toBe("");
  await policy.close();
  await expect(terms).not.toBeChecked();
  await terms.check();
  await expect(button(page, "Continue")).toBeEnabled();
  await button(page, "Cancel").click();
  await expect(modal(page)).toHaveCount(0);
  expect(connections).toBe(0);

  await page.evaluate((token) => {
    location.hash = "live=" + token;
  }, token);
  await expect(terms).toBeVisible();
  await expect(page).toHaveURL("/studio/");
  expect(connections).toBe(0);
  await agreeAndContinue(page);
  await expect(modal(page).getByRole("alert")).toContainText("already used");
  expect(connections).toBe(1);
  const pasted = field(page, "Paste the one-time link");
  await pasted.fill(new URL(page.url()).origin + "/#live=" + token);
  await pasted.press("Enter");
  await expect(button(page, "Continue")).toBeDisabled();
  expect(connections).toBe(1);
  await agreeAndContinue(page);
  await expect.poll(() => connections).toBe(2);
  await expect(terms).not.toBeChecked();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(token);
});

test("connect guide rejects foreign links and fits narrow touch screens", async ({ page }) => {
  let connections = 0;
  page.on("websocket", () => connections++);
  await page.goto("/studio/");
  for (const width of [280, 320, 390, 480, 561, 850, 1081, 1366]) {
    await page.setViewportSize({ width, height: 740 });
    await button(page, "Connect server").click();
    await expect(modal(page)).toContainText("cmdp studio");
    await button(page, "Server requirements").click();
    await expect(modal(page).getByText(/Players and RCON/)).toBeVisible();
    await expect(modal(page)).toHaveJSProperty("scrollLeft", 0);
    expect(await modal(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
    await button(page, "Server requirements").click();
    await expect(modal(page).getByText(/Players and RCON/)).toBeHidden();
    await button(page, "Cancel").click();
    await expect(modal(page)).toHaveCount(0);
  }
  await button(page, "Connect server").click();
  await field(page, "Paste the one-time link").fill("https://other.example/#live=" + "a".repeat(32));
  await agreeAndContinue(page);
  await expect(modal(page).getByRole("alert")).toContainText("complete link");
  await expect(modal(page).getByRole("checkbox")).not.toBeChecked();
  const replacement = field(page, "Paste the one-time link");
  await replacement.fill(new URL(page.url()).origin + "/#live=" + "b".repeat(32));
  await replacement.press("Enter");
  await expect(button(page, "Continue")).toBeDisabled();
  expect(connections).toBe(0);
  await button(page, "Cancel").click();
  await expect(button(page, "New preset")).toBeVisible();
});

test.describe("isolated live server", () => {
  test.skip(
    !process.env.STUDIO_PLUGIN_JAR || process.env.PAPER_SMOKE_EULA !== "true",
    "Opt in with an isolated Paper test build.",
  );

  test("pair, publish, merge, authorize actions and recover a draft", async ({
    page,
    baseURL,
    context,
  }) => {
    test.setTimeout(420_000);
    const origin = new URL(baseURL!).origin;
    const paper = await bootPaper(origin);
    const file = join(paper.folder, "presets.json");
    const raw = () => readFileSync(file, "utf8");
    const doc = () => JSON.parse(raw());
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const capture = async (name: string) => {
      if (!process.env.STUDIO_QA) return;
      await page.waitForTimeout(250);
      await page.screenshot({
        path: join(process.env.STUDIO_QA, name + ".png"),
        animations: "disabled",
        mask: [page.locator(".console-command code"), page.locator("#invite")],
      });
    };
    let serverId = "";
    async function confirm() {
      await expect(modal(page)).toContainText("Approve this browser");
      const command = await modal(page).locator(".console-command code").innerText();
      if (!/^cmdp studio approve \d{8}$/.test(command)) throw new Error("No approval command");
      await capture("approval");
      paper.command(command);
      const id = (await paper.wait(/Studio connected\. Server ID ([0-9a-f]{8})\./))[1];
      if (serverId) expect(id).toBe(serverId);
      serverId = id;
      await expect(button(page, "Server connection")).toBeVisible();
      await expect(modal(page)).toHaveCount(0);
    }
    try {
      const original = raw();
      await page.goto("/studio/");
      await button(page, "Load example presets").click();
      await field(page, "Window title").fill("Local only");
      await expect.poll(() => local(page)).toContain("Local only");
      const localWork = await local(page);
      const link = await paper.invite();
      await button(page, "Connect server").click();
      await field(page, "Paste the one-time link").fill(link);
      await agreeAndContinue(page);
      await confirm();
      await expect(button(page, "Select reason_prompt")).toBeVisible();
      await expect(button(page, "In sync")).toBeVisible();
      expect(await local(page)).toEqual(localWork);
      const used = await context.newPage();
      await used.goto(link);
      await agreeAndContinue(used);
      await expect(modal(used)).toContainText("already used");
      expect(new URL(used.url()).hash).toBe("");
      await used.close();

      await button(page, "Import").click();
      await button(page, "Use local library").click();
      await expect(field(page, "Merge into draft")).toBeChecked();
      await button(page, "Use selected local preset").click();
      await expect(field(page, "Paste JSON")).toHaveValue(/Local only/);
      await capture("local-import");
      await page.setViewportSize({ width: 320, height: 690 });
      await capture("local-import-320");
      expect(await modal(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(button(page, "Merge presets")).toBeInViewport({ ratio: 1 });
      await page.setViewportSize({ width: 1440, height: 900 });
      await button(page, "Merge presets").click();
      await expect(field(page, "Window title")).toHaveValue("Local only");
      await expect(button(page, "Select reason_prompt")).toBeVisible();
      await expect(button(page, "Select rename_item_prompt")).toBeVisible();
      await expect(button(page, "Review changes")).toBeVisible();
      expect(raw()).toBe(original);
      expect(await local(page)).toEqual(localWork);
      await button(page, "Undo").click();
      await expect(button(page, "In sync")).toBeVisible();

      await button(page, "Behavior").click();
      await field(page, "Validator alias").fill("studio_missing_validator");
      await button(page, "Review changes").click();
      await button(page, "Publish changes").click();
      await expect(modal(page).getByRole("alert")).toContainText("Unknown validator");
      expect(raw()).toBe(original);
      await button(page, "Back to editor").click();
      await button(page, "Undo").click();
      await expect(button(page, "In sync")).toBeVisible();
      await button(page, "Select rename_item_prompt").click();
      await field(page, "Window title").fill("Server Studio");
      await expect(button(page, "Review changes")).toBeVisible();
      await button(page, "Configuration").click();
      await button(page, "Syntax").click();
      await field(page, "Opening delimiter").fill("[");
      await field(page, "Closing delimiter").fill("]");
      await expect(button(page, "Review changes")).toHaveCount(0);
      await button(page, "Presets").click();
      await expect(field(page, "Window title")).toHaveValue("Server Studio");
      await expect(page.locator(".reference code")).toHaveText("<@rename_item_prompt>");
      await expect(button(page, "Review changes")).toBeVisible();
      expect(raw()).toBe(original);
      await capture("draft");
      for (const width of [
        280, 320, 390, 409, 440, 481, 540, 561, 640, 666, 730, 852, 901, 995, 1081, 1440,
      ]) {
        await page.setViewportSize({ width, height: 815 });
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
        );
        const overlap = await page.locator(".topbar:visible").evaluate((bar) => {
          const bounds = Array.from(bar.querySelectorAll("button,.save-state"))
            .filter((el) => el.getBoundingClientRect().width > 0)
            .map((el) => el.getBoundingClientRect());
          return bounds.some(
            (rect, i) =>
              rect.left < 0 ||
              rect.right > innerWidth + 1 ||
              (i > 0 && bounds[i - 1].right > rect.left + 0.5),
          );
        });
        expect.soft(overlap, "Server toolbar at " + width).toBe(false);
        if ([280, 390, 901].includes(width)) await capture("draft-" + width);
      }
      await button(page, "Review changes").click();
      await expect(modal(page)).toContainText("Server Studio");
      await expect(modal(page)).toContainText("#" + serverId);
      await expect(modal(page)).toContainText(JSON.parse(original).prompts[1].title);
      await capture("review");
      await button(page, "Publish changes").click();
      await expect(button(page, "In sync")).toBeVisible();
      expect(doc().prompts[1].title).toBe("Server Studio");
      expect(readFileSync(join(paper.folder, "presets.before-studio.json"), "utf8")).toBe(original);
      expect(doc().prompts[2].behavior.sensitive).toBe(true);
      expect(await local(page)).toEqual(localWork);
      await button(page, "Server connection").click();
      await capture("session");
      await button(page, "Restore previous draft").click();
      await button(page, "Restore draft").click();
      await expect(button(page, "Review changes")).toBeVisible();
      await button(page, "Undo").click();
      await expect(button(page, "In sync")).toBeVisible();

      await button(page, "Select reason_prompt").click();
      await field(page, "Prompt text").fill("Unpublished question");
      paper.command("cmdp preset add outside <Created by console>");
      await expect(button(page, "Server changed")).toBeVisible();
      await button(page, "Server changed").click();
      await button(page, "Compare server copy").click();
      await expect(modal(page)).toContainText("outside");
      await capture("merge");
      await button(page, "Update draft").click();
      await expect(button(page, "Select outside")).toBeVisible();
      await expect(field(page, "Prompt text")).toHaveValue("Unpublished question");
      const elsewhere = doc();
      elsewhere.prompts[0].prompt_text = "Concurrent server edit";
      writeFileSync(file, JSON.stringify(elsewhere));
      await expect(button(page, "Server changed")).toBeVisible();
      await button(page, "Server changed").click();
      await button(page, "Compare server copy").click();
      await expect(modal(page)).toContainText("Concurrent server edit");
      await expect(button(page, "Update draft")).toBeDisabled();
      await capture("conflicts");
      await button(page, "+ Keep draft").click();
      await button(page, "Update draft").click();
      await button(page, "Review changes").click();
      await button(page, "Publish changes").click();
      await expect(button(page, "In sync")).toBeVisible();
      expect(doc().prompts[0].prompt_text).toBe("Unpublished question");

      const beforeActions = raw();
      await button(page, "Select log_reason").click();
      await field(page, "Command").fill("say Reviewed");
      await button(page, "Review changes").click();
      await button(page, "Request approval").click();
      await expect(modal(page)).toContainText("Approve action changes");
      await expect(modal(page)).toContainText("Runs as console");
      const cancelled = await modal(page).locator(".console-command code").innerText();
      await capture("review-action");
      await button(page, "Cancel request").click();
      await expect(modal(page)).toHaveCount(0);
      expect(raw()).toBe(beforeActions);
      await button(page, "Review changes").click();
      await button(page, "Request approval").click();
      const apply = await modal(page).locator(".console-command code").innerText();
      if (!/^cmdp studio apply [0-9a-f]{12}$/.test(apply)) throw new Error("No apply command");
      if (apply === cancelled) throw new Error("Repeated approval code");
      expect(raw()).toBe(beforeActions);
      paper.command(apply);
      await expect(button(page, "In sync")).toBeVisible();
      expect(doc().post_commands[0].command).toBe("say Reviewed");

      await button(page, "Select rename_item_prompt").click();
      await field(page, "Window title").fill("After reconnect");
      paper.command("cmdp studio stop");
      await expect(button(page, "Reconnect")).toBeVisible();
      await capture("disconnected");
      expect(await local(page)).toBe(localWork);
      await button(page, "Server connection").click();
      const reason = await modal(page).getByRole("alert").innerText();
      await page.keyboard.press("Escape");
      const invitation = await paper.invite();
      await page.evaluate((url) => (location.hash = new URL(url).hash), invitation);
      await expect(modal(page).getByRole("alert")).toHaveText(reason);
      await button(page, "Cancel").click();
      await button(page, "Reconnect").click();
      await field(page, "Paste the one-time link").fill("invalid");
      await agreeAndContinue(page);
      await expect(modal(page).getByRole("alert")).toContainText("complete link");
      await button(page, "Cancel").click();
      await button(page, "Server connection").click();
      await expect(modal(page).getByRole("alert")).toHaveText(reason);
      await modal(page).getByRole("button", { name: "Reconnect" }).click();
      await field(page, "Paste the one-time link").fill(invitation);
      await agreeAndContinue(page);
      await confirm();
      await expect(field(page, "Window title")).toHaveValue("After reconnect");
      await button(page, "Server connection").click();
      await button(page, "Disconnect").click();
      await button(page, "Discard and leave").click();
      await expect(field(page, "Window title")).toHaveValue("Local only");
      await button(page, "Undo").click();
      await expect(field(page, "Window title")).not.toHaveValue("Local only");
      await paper.wait(/Studio disconnected/);

      // The same preset in the same position must still have a separate sample per workspace.
      await button(page, "Import").click();
      await field(page, "Paste JSON").fill(JSON.stringify(doc().prompts[0]));
      await button(page, "Replace library").click();
      const sample = field(page, "Sample chat answer");
      await sample.fill("Local sample");
      await page.goto(await paper.invite());
      await agreeAndContinue(page);
      await confirm();
      await expect(sample).toHaveValue("");
      await sample.fill("Server sample");
      expect(new URL(page.url()).hash).toBe("");
      paper.command("cmdp studio status");
      const status = await paper.wait(/Studio is connected .*Server ID ([0-9a-f]{8})\./);
      expect(status[1]).toBe(serverId);

      // A command written on disk without a plugin reload also needs a console review,
      // even if the only browser edit is a harmless prompt.
      const diskOnly = doc();
      diskOnly.post_commands[0].command = "say Disk only";
      writeFileSync(file, JSON.stringify(diskOnly));
      await expect(button(page, "Server changed")).toBeVisible();
      await button(page, "Server changed").click();
      await button(page, "Compare server copy").click();
      await button(page, "Actions pending").click();
      await expect(modal(page)).toContainText("aren’t active yet");
      await button(page, "Done").click();
      await expect(sample).toHaveValue("Server sample");
      await button(page, "Select rename_item_prompt").click();
      await field(page, "Window title").fill("Harmless prompt");
      await page.keyboard.press("Control+s");
      await expect(modal(page)).toContainText("Actions on disk differ");
      await modal(page).locator("summary").click();
      await expect(modal(page).getByText("say Disk only", { exact: true })).toBeVisible();
      await button(page, "Request approval").click();
      await expect(modal(page)).toContainText("Approve action changes");
      await button(page, "Cancel request").click();
      await expect(modal(page)).toHaveCount(0);
      expect(doc()).toEqual(diskOnly);
      await button(page, "Undo").click();
      await expect(button(page, "Actions pending")).toBeVisible();

      paper.command("cmdp reload");
      await expect(button(page, "Reconnect")).toBeVisible();
      await button(page, "Select reason_prompt").click();
      await sample.fill("Server draft sample");
      await button(page, "Server connection").click();
      await button(page, "Leave draft").click();
      await expect(button(page, "Connect server")).toBeVisible();
      await expect(sample).toHaveValue("");
      expect(errors).toEqual([]);
    } finally {
      await paper.stop();
    }
  });
});
