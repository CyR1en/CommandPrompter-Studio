import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isMap, parse } from "yaml";
import {
  editYaml,
  readYaml,
  sectionLine,
  type Path,
  type Value,
  type YamlFile,
} from "../src/config/document";
import { fieldsFor, filenames, sections } from "../src/config/fields";
import { inspectConfig, promptTokens } from "../src/config/validation";
import { example, localSettings } from "../src/config/previewData";
import { templates } from "../src/templates";
import { reference } from "../src/model";
import { itemSlots, playerSlots } from "../src/preview/sample";

function load(source: string) {
  return readYaml(readFileSync(new URL("../fixtures/" + source, import.meta.url), "utf8"));
}
const defaults = { "config.yml": load("config.yml"), "prompt-config.yml": load("prompt-config.yml") };
const core = defaults["config.yml"],
  prompts = defaults["prompt-config.yml"];
const inspect = (file: YamlFile) => inspectConfig(file, defaults[file.file]);
const set = (file: YamlFile, path: Path, value: Value | Value[]) =>
  editYaml(file, { kind: "set", path, value });

test("all generated settings are editable and the plugin defaults pass validation", () => {
  for (const file of filenames) {
    const config = defaults[file];
    assert.equal(config.file, file);
    assert.deepEqual(inspect(config).issues, []);
    assert.equal(inspect(config).custom.size, 0);
    const fields = fieldsFor(file).map(({ field }) => field.path);
    assert.equal(new Set(fields).size, fields.length);
    const unclaimed = new Set(fields);
    function walk(node: unknown, path = "") {
      if (unclaimed.delete(path)) return;
      assert.ok(isMap(node), "Unmapped value " + path);
      for (const { key, value } of node.items) walk(value, path ? path + "." + key : String(key));
    }
    walk(config.doc.contents);
    assert.deepEqual([...unclaimed], file === "config.yml" ? [] : ["screen-mappings"]);
  }
});

test("visual changes preserve comments, extension keys, numeric spellings and string types", () => {
  const original = readYaml(
    "# keep me\nPrompt-Timeout: 45 # timeout\nCancel-Keyword: 007\nThird-Party:\n  off: 007\n  words: ['on', no]\n",
  );
  const changed = set(original, "Prompt-Timeout", 12);
  assert.match(changed.source, /# keep me\nPrompt-Timeout: 12 # timeout/);
  assert.match(changed.source, /off: 007/);
  assert.equal(inspect(changed).get("Cancel-Keyword"), "007");
  assert.equal(inspect(changed).get("Prompt-Prefix"), inspect(core).get("Prompt-Prefix"));
  assert.equal(changed.doc.has("Prompt-Prefix"), false);
  assert.deepEqual(inspect(changed).values("Permission-Attachment.Permissions"), []);
  assert.equal(changed.doc.has("Permission-Attachment"), false);
  const typed = set(
    set(set(changed, "Cancel-Keyword", "no"), "Enable-Permission", true),
    "Prompt-Timeout-Warnings",
    [10, 5],
  );
  const values = parse(typed.source, { version: "1.1", stringKeys: true });
  assert.equal(values["Cancel-Keyword"], "no");
  assert.equal(values["Enable-Permission"], true);
  assert.deepEqual(values["Prompt-Timeout-Warnings"], [10, 5]);
  assert.deepEqual(values["Third-Party"].words, ["on", false]);
  assert.equal(original.doc.get("Prompt-Timeout"), "45");
  assert.deepEqual(inspect(typed).issues, []);
});

test("only stored sequences override command list defaults, including an explicit empty list", () => {
  const path = "Ignored-Commands";
  for (const source of ["{Ignored-Commands}", "Prompt-Timeout: 60"]) {
    const config = inspect(readYaml(source));
    assert.equal(config.hasStoredList(path), false);
    assert.deepEqual(config.values(path), ["sampleCommand", "sampleCommand2"]);
  }
  const empty = inspect(readYaml("Ignored-Commands: []"));
  assert.equal(empty.hasStoredList(path), true);
  assert.deepEqual(empty.values(path), []);
});

test("adding, renaming and deleting dynamic keys works with dots and reserved JS property names", () => {
  const path = ["Input-Validation", "allow.me"];
  const withRule = editYaml(prompts, {
    kind: "set",
    path,
    value: { Alias: "allow", Regex: "^[a-z]+$", "Online-Player": false },
  });
  const renamed = editYaml(withRule, { kind: "rename", path, name: "__proto__" });
  assert.equal(inspect(renamed).get(["Input-Validation", "__proto__", "Alias"]), "allow");
  assert.equal(renamed.doc.hasIn(path), false);
  assert.deepEqual(inspect(renamed).issues, []);
  const removed = editYaml(renamed, { kind: "remove", path: ["Input-Validation", "__proto__"] });
  assert.equal(inspect(removed).custom.size, 0);
  const permissions = set(
    core,
    ["Permission-Attachment", "Permissions", "build.mod"],
    ["world.build", "cmd.fly"],
  );
  assert.deepEqual(inspect(permissions).values(["Permission-Attachment", "Permissions", "build.mod"]), [
    "world.build",
    "cmd.fly",
  ]);
  const missing = readYaml("TextPrompt: {Clickable-Cancel: false}\n");
  const mapped = set(missing, ["screen-mappings", "who"], "PLAYER");
  assert.equal(inspect(mapped).get(["screen-mappings", "who"]), "PLAYER");
  assert.equal(mapped.doc.has("Input-Validation"), false);
});

test("validation, field reads and preview aliases avoid per-entry scans of large mappings", (t) => {
  const rules = Array.from({ length: 300 }, (_, i) => "rule." + i);
  const file = readYaml(
    "Input-Validation:\n" + rules.map((name, i) => `  ${name}: {Alias: v${i}, Regex: '.*'}\n`).join(""),
  );
  const groups = readYaml(
    "Permission-Attachment:\n  Permissions:\n" +
      rules.map((name) => `    ${name}: [${name}.use]\n`).join(""),
  );
  const validators = file.doc.get("Input-Validation", true);
  const permissions = groups.doc.getIn(["Permission-Attachment", "Permissions"], true);
  assert.ok(isMap(validators) && isMap(permissions));
  // YAMLMap.get scans the entire prefix of the mapping up to the requested key.
  const getValidator = t.mock.method(validators, "get");
  const getGroup = t.mock.method(permissions, "get");
  const config = inspect(file);
  const general = inspect(groups);
  assert.deepEqual(config.issues, []);
  assert.deepEqual(general.issues, []);
  for (const [i, name] of rules.entries()) {
    assert.equal(config.get(["Input-Validation", name, "Alias"]), "v" + i);
    assert.equal(config.get(["Input-Validation", name, "JS-Expression"]), "");
    const path = ["Permission-Attachment", "Permissions", name];
    assert.ok(general.hasStoredList(path));
    assert.deepEqual(general.values(path), [name + ".use"]);
  }
  assert.deepEqual(
    localSettings(general, config)?.validators,
    rules.map((_, i) => "v" + i),
  );
  assert.equal(getValidator.mock.callCount(), 0);
  assert.equal(getGroup.mock.callCount(), 0);
});

test("imports reject the wrong file, ambiguous YAML and invalid section shapes", () => {
  assert.throws(() => readYaml(core.source, "prompt-config.yml"), /belong in config.yml/);
  for (const source of [
    "other: 1",
    "- a",
    "Prompt-Prefix: ab\n---\nPrompt-Prefix: cd",
    "PlayerUI: invalid",
    "PlayerUI: {Size: [5]}",
    "Prompt-Timeout: 50\nSignUI: {}",
    "Ignored-Commands: hello",
    "Prompt-Timeout-Warnings: [[1]]",
    "Input-Validation: {item: [one]}",
    "screen-mappings: {one: {key: value}}",
    "SignUI: {a: &test hi, b: *test}",
    "Locale: !unsafe no",
    "Prompt-Prefix: [",
    "Locale: " + "字".repeat(350000),
  ])
    assert.throws(() => readYaml(source));
  assert.throws(() => readYaml("Debug-Mode: true\nDebug-Mode: false"), /Line 2/);
  assert.throws(
    () => readYaml("Input-Validation:\r\n  'rule.one': {Alias: first, Alias: second}"),
    /Line 2, column 30.*Map keys must be unique/,
  );
  assert.throws(
    () => readYaml("Input-Validation:\n  rule.one: {Regex: [one]}"),
    /Input-Validation\.rule\.one\.Regex must be a single value/,
  );
  assert.throws(
    () => readYaml("Permission-Attachment: {Permissions: {build.mod: [[bad]]}}"),
    /Permissions\.build\.mod must be a list of values/,
  );
});

test("legacy prompt delimiters are checked at their source unless explicit syntax wins", () => {
  for (const regex of ['".*?]', "[.*?'", "\u007f.*?]", "[.*?\u2003", "[.*?[", "{.*?}"]) {
    const config = inspect(set(core, "Argument-Regex", regex));
    assert.ok(
      config.issues.some((issue) => issue.path === "Argument-Regex"),
      regex,
    );
    assert.ok(!config.issues.some((issue) => issue.path.startsWith("Syntax.Prompt.")), regex);
    assert.equal(localSettings(config, inspect(prompts)), undefined);
  }
  const explicit = inspect(set(set(core, "Argument-Regex", '".*?]'), "Syntax.Prompt.Close", "]"));
  assert.deepEqual(explicit.issues, []);
  assert.deepEqual(promptTokens(explicit.get), ["<", "]"]);
  const legacy = inspect(set(core, "Argument-Regex", "  [.*?]\t"));
  assert.deepEqual(legacy.issues, []);
  assert.deepEqual(promptTokens(legacy.get), ["[", "]"]);
  assert.deepEqual(promptTokens(inspect(set(core, "Argument-Regex", "[]")).get), ["<", ">"]);
  assert.ok(inspect(set(core, "Syntax.Prompt.Open", "x".repeat(17))).issues.length);
});

test("checks follow plugin bounds, legacy delimiters, repeated keys and layout conflicts", () => {
  for (const [path, value] of [
    ["Prompt-Timeout", 3601],
    ["Max-Answer-Length", 0],
    ["Enable-Permission", "yes"],
    ["Prompt-Timeout-Warnings", ["5"]],
    ["Prompt-Timeout-Warnings", [0]],
    ["Syntax.Prompt.Open", "< "],
    ["Syntax.Template.Open", "<+"],
  ] satisfies [string, Value | Value[]][])
    assert.ok(
      inspect(set(core, path, value)).issues.some((i) => i.path === path),
      path,
    );
  const old = inspect(set(core, "Argument-Regex", "[.*?]"));
  assert.deepEqual(promptTokens(old.get), ["[", "]"]);
  assert.ok(inspect(set(core, "Argument-Regex", "{.*?}")).issues.length > 0);
  for (const [path, value] of [
    ["DialogUI.Defaults.Number.Step", 0],
    ["DialogUI.Defaults.Number.Max", -4],
    ["DialogUI.Defaults.Text.Width", 1025],
    ["SignUI.Material", "APPLE"],
    ["PlayerUI.Size", 9],
    ["PlayerUI.Next.Column", 3],
    ["ConfirmationUI.GUI.Info-Item.Slot", 11],
    ["AnvilGUI.Item.Item-Model", "Bad Model"],
    ["Input-Validation.Alpha-Sample.Alias", "is"],
    ["Input-Validation.Alpha-Sample.Regex", "("],
    ["screen-mappings.D", "SIGN"],
    ["screen-mappings.custom", "UNKNOWN"],
  ] satisfies [string, Value][])
    assert.ok(inspect(set(prompts, path, value)).issues.length > 0, path);
  assert.deepEqual(inspect(set(prompts, "SignUI.Material", "minecraft:cherry_sign")).issues, []);
  assert.deepEqual(inspect(set(prompts, "DialogUI.Defaults.Number.Step", 0.25)).issues, []);
  assert.deepEqual(inspect(set(prompts, "Input-Validation.Integer-Sample.Regex", "(?i)abc")).issues, []);
});

test("resetting a section restores only its own defaults", () => {
  const custom = set(set(prompts, "PlayerUI.Size", 27), "DialogUI.Title", "A new title");
  const reset = editYaml(custom, { kind: "reset", path: "PlayerUI.Size", defaults: prompts });
  assert.deepEqual([...inspect(reset).custom], ["DialogUI.Title"]);
  assert.equal(inspect(reset).get("PlayerUI.Size"), "54");
  assert.equal(inspect(custom).get("PlayerUI.Size"), "27");
});

test("editing a value keeps unrelated bytes intact and list changes retain item comments", () => {
  const source =
    "# config\r\nPrompt-Timeout:   45  # timeout\r\nIgnored-Commands:\r\n- test # my note\r\n- hello\r\n";
  const updated = set(readYaml(source), "Prompt-Timeout", 123);
  assert.equal(updated.source, source.replace("45", "123"));
  const added = editYaml(updated, { kind: "append", path: "Ignored-Commands", values: ["on", "no"] });
  const removed = editYaml(added, { kind: "remove", path: ["Ignored-Commands", 1] });
  assert.match(removed.source, /test # my note/);
  assert.deepEqual(parse(removed.source, { version: "1.1" })["Ignored-Commands"], ["test", "on", "no"]);
  const anvil = sections.find((s) => s.id === "anvil")!;
  assert.equal(sectionLine(removed, anvil), undefined);
  assert.equal(sectionLine(readYaml("# test\r\nAnvilGUI:\r\n  'Custom-Title': Hello\r\n"), anvil), 3);
});

test("quoting supports apostrophes, multiline messages and nested flow values", () => {
  const original = readYaml("AnvilGUI: {Custom-Title: old, Item: {Material: Paper}} # other\n");
  for (const text of ["", "yes", "it's #1: [hello]", "   ", "A\nB", "a \\ b : )", "💬 <gold>Title"]) {
    const edited = set(original, "AnvilGUI.Custom-Title", text);
    assert.equal(parse(edited.source, { version: "1.1" }).AnvilGUI["Custom-Title"], text);
    assert.match(edited.source, /# other/);
  }
  const groups = set(core, ["Permission-Attachment", "Permissions", "on"], ["world.enter"]);
  assert.deepEqual(parse(groups.source, { version: "1.1" })["Permission-Attachment"].Permissions.on, [
    "world.enter",
  ]);
});

test("plain null loads the default, quoted text stays literal and numeric checks follow the loader", () => {
  const omitted = inspect(readYaml("{Prompt-Timeout, Cancel-Keyword}"));
  assert.equal(omitted.get("Prompt-Timeout"), "300");
  assert.equal(omitted.get("Cancel-Keyword"), "cancel");
  assert.deepEqual(omitted.issues, []);
  const source = inspect(
    readYaml("Prompt-Timeout: ~\nCancel-Keyword: null\nPrompt-Prefix: 'null'\nDebug-Mode: on\n"),
  );
  assert.equal(source.get("Prompt-Timeout"), "300");
  assert.equal(source.get("Cancel-Keyword"), "cancel");
  assert.equal(source.get("Prompt-Prefix"), "null");
  assert.deepEqual(source.issues, []);
  assert.deepEqual(inspect(readYaml("Prompt-Timeout: 45.0")).issues, []);
  for (const yaml of [
    "Prompt-Timeout: '45.0'",
    "Prompt-Timeout: 010",
    "Ignored-Commands: [null]",
    "Prompt-Timeout: 2147483648",
    "Debug-Mode: 'on'",
  ])
    assert.ok(inspect(readYaml(yaml)).issues.length > 0, yaml);
});

test("each file contributes only valid local settings and explicit preset controls win", () => {
  const general = inspect(readYaml("Syntax: {Prompt: {Open: '[', Close: ']'}}"));
  const config = inspect(
    readYaml(
      "ConfirmationUI: {Default-Mode: chat, GUI: {Confirm-Item: {Material: APPLE}}}\nPlayerUI: {Size: 18}",
    ),
  );
  const profile = localSettings(general, config)!;
  assert.equal(reference(templates.post_command, profile.delimiters), "[!@send_message]");
  assert.equal(reference(templates.approval_gate, profile.delimiters), "[!gate:@trade_request]");
  const confirmed = profile.preview(templates.confirmation);
  assert.deepEqual(confirmed.prompt, templates.confirmation);
  assert.equal(confirmed.defaults.confirmation?.[11]?.name, "APPLE");
  assert.equal(confirmed.defaults.confirmation?.[11]?.label, templates.confirmation.confirm_text);
  const player = {
    ...templates.player_ui,
    cancel_button: {
      show: false,
      slot: 4,
      button_icon: "BARRIER",
      button_text: "",
      button_hover_text: "",
      custom_model_data: 0,
    },
  };
  const layout = profile.preview(player).defaults.players;
  assert.equal(layout?.rows, 2);
  assert.equal(playerSlots(player, 0, "", layout)[13], undefined);
  const invalid = inspect(set(core, "Max-Answer-Length", 9999));
  const validOnly = localSettings(invalid, config)!;
  assert.equal(validOnly.delimiters, undefined);
  assert.equal(validOnly.preview(player).defaults.maxAnswerLength, undefined);
  assert.equal(validOnly.preview(player).defaults.players?.rows, 2);
  assert.equal(localSettings(inspect(core), inspect(prompts)), undefined);
});

test("pack settings follow the plugin's anvil, player search, head and navigation precedence", () => {
  const config = inspect(
    readYaml(`
AnvilGUI:
  Item: {Item-Model: "ui:input", Custom-Model-Data: 5}
  CancelItem: {Item-Model: "ui:cancel", Custom-Model-Data: 6}
  ResultItem: {Item-Model: "ui:result", Custom-Model-Data: 7}
PlayerUI:
  Skull-Item-Model: "ui:head"
  Skull-Custom-Model-Data: 8
  Empty-Item-Model: "ui:empty"
  Previous: {Item-Model: "ui:back", Custom-Model-Data: 9}
  Search:
    Item-Model: "ui:search"
    Custom-Model-Data: 10
    AnvilItem: {ItemModel: "ui:typing", CustomModelData: 11}
    ResultItem: {ItemModel: "ui:find", CustomModelData: 12}
    CancelItem: {ItemModel: "ui:stop", CustomModelData: 13}
`),
  );
  assert.deepEqual(config.issues, []);
  const general = inspect(core);
  const anvil = example("anvil", general, config)!.prompt;
  assert.equal(anvil.type, "anvil");
  assert.equal(anvil.left_button.item_model, "ui:input");
  assert.equal(anvil.left_button.custom_model_data, 5);
  assert.equal(anvil.right_button.item_model, "ui:cancel");
  assert.equal(anvil.right_button.custom_model_data, 6);
  const profile = localSettings(general, config)!;
  const preset = profile.preview(templates.anvil);
  assert.deepEqual(preset.prompt, templates.anvil);
  assert.equal(preset.defaults.anvil?.result.item_model, "ui:result");
  assert.equal(preset.defaults.anvil?.result.custom_model_data, 7);
  const { players, anvil: search } = profile.preview(templates.player_ui).defaults;
  assert.ok(players);
  const slots = playerSlots(templates.player_ui, 0, "", players);
  assert.equal(slots[0]?.item_model, "ui:head");
  assert.equal(slots[0]?.custom_model_data, 8);
  assert.equal(slots[47]?.item_model, "ui:back");
  assert.equal(slots[47]?.custom_model_data, 9);
  assert.equal(slots[53]?.item_model, "ui:search");
  assert.equal(slots[53]?.custom_model_data, 10);
  assert.equal(playerSlots(templates.player_ui, 0, "nobody", players)[22]?.item_model, "ui:empty");
  assert.equal(players.search.left_button.item_model, "ui:typing");
  assert.equal(players.search.left_button.custom_model_data, 11);
  assert.equal(search?.result.item_model, "ui:find");
  assert.equal(search?.result.custom_model_data, 12);
  assert.equal(players.search.right_button.item_model, "ui:stop");
  assert.equal(players.search.right_button.custom_model_data, 13);
  const previous_button = {
    show: true,
    slot: 2,
    button_text: "Back",
    button_icon: "paper",
    button_hover_text: "",
    item_model: "ui:custom",
    custom_model_data: 14,
  };
  const overridden = playerSlots({ ...templates.player_ui, previous_button }, 0, "", players)[47];
  assert.equal(overridden?.item_model, "ui:custom");
  assert.equal(overridden?.custom_model_data, 14);
});

test("pack models reach all item picker surfaces and confirmation filler independently", () => {
  const config = inspect(
    readYaml(`
ItemUI:
  Filler: {Item-Model: "ui:filler"}
  Cancel: {Item-Model: "ui:close"}
  Previous: {Item-Model: "ui:prev"}
  Next: {Item-Model: "ui:next"}
  Info: {Item-Model: "ui:info"}
  Page-Info: {Item-Model: "ui:page"}
  Empty: {Item-Model: "ui:empty"}
ConfirmationUI:
  GUI:
    Filler-Item: {Item-Model: "ui:background"}
    Confirm-Item: {Item-Model: "ui:yes"}
`),
  );
  const profile = localSettings(inspect(core), config)!;
  const models = profile.preview(templates.item).defaults.itemModels;
  const catalog = itemSlots({ ...templates.item, category: "nothing" }, 0, models);
  assert.deepEqual(
    [22, 45, 46, 49, 52, 53].map((n) => catalog[n]?.item_model),
    ["ui:empty", "ui:prev", "ui:filler", "ui:page", "ui:next", "ui:close"],
  );
  const inventory = itemSlots({ ...templates.item, source: "inventory" }, 0, models);
  assert.equal(inventory[50]?.item_model, "ui:info");
  assert.equal(inventory[36]?.item_model, "ui:filler");
  const hand = itemSlots({ ...templates.item, source: "hand" }, 0, models);
  assert.equal(hand[0]?.item_model, "ui:filler");
  assert.equal(hand[8]?.item_model, "ui:close");
  const confirm = profile.preview(templates.confirmation).defaults.confirmation;
  assert.equal(confirm?.[0]?.item_model, "ui:background");
  assert.equal(confirm?.[11]?.item_model, "ui:yes");
  assert.equal(itemSlots(templates.item, 0)[46]?.item_model, undefined);
});
