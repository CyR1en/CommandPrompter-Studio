import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Ajv from "ajv";
import {
  bytes,
  exportText,
  maxBytes,
  parseEntry,
  parseFile,
  pretty,
  rawEntry,
  reference,
  serialize,
  type Library,
} from "../src/model";
import { types, templates, starter, uniqueId } from "../src/templates";
import { validate } from "../src/validation";
import { record } from "../src/history";
import { workspacePage } from "../src/workspace";
import { sampleFeedback } from "../src/preview/answers";
import { confirmationSlots, itemSlots, playerSlots } from "../src/preview/sample";

const fixture = readFileSync("fixtures/presets.json", "utf8");
const schema = JSON.parse(readFileSync("fixtures/presets.schema.json", "utf8"));
const fileIsValid = new Ajv({ strict: false }).compile(schema);

test("all templates, examples and the plugin's presets round-trip through its published schema", () => {
  assert.equal(Object.keys(types).length, 10);
  const original = parseFile(fixture);
  assert.deepEqual(serialize(original), JSON.parse(fixture));
  for (const lib of [original, starter(), { entries: Object.values(templates) }]) {
    assert.deepEqual(validate(lib), []);
    const text = exportText(lib);
    const file = JSON.parse(text);
    assert.ok(fileIsValid(file), JSON.stringify(fileIsValid.errors));
    assert.deepEqual(serialize(parseFile(text)), file);
    for (const entry of lib.entries) {
      assert.deepEqual(parseEntry(pretty(rawEntry(entry)), entry.type), entry);
    }
  }
});

test("preserves optional arrays, metadata and custom flags even when empty", () => {
  const doc = {
    $schema: "schema/presets.schema.json",
    prompts: [{ ...templates.chat, behavior: { flags: { a: "b", alias: "" }, answer_type: "NONE" } }],
    post_commands: [],
    approval_gates: [],
    conditional_post_commands: [],
  };
  assert.deepEqual(serialize(parseFile(pretty(doc))), doc);
  assert.deepEqual(serialize(parseFile('{"prompts":[]}')), { prompts: [], post_commands: [] });
});

test("normalizes legacy aliases and accepts a single prompt", () => {
  const file = parseFile(
    '{"id":"emerald","type":"item","prompt_text":"Pick","output_format":"amount","sound_key":"block.note_block.pling"}',
  );
  assert.deepEqual(file.entries, [
    {
      id: "emerald",
      type: "item",
      prompt_text: "Pick",
      output: "amount",
      sound: "block.note_block.pling",
    },
  ]);
  const gate = parseFile(
    pretty({
      approval_gates: [
        {
          id: "gate",
          target: "{0}",
          message: "Request",
          on_deny_action: { execute_as: "player", command: "say No" },
        },
      ],
    }),
  );
  assert.deepEqual(serialize(gate).approval_gates?.[0].on_deny, {
    execute_as: "player",
    command: "say No",
  });
});

test("bad JSON, extra or duplicate fields and invalid primitive types never silently overwrite a file", () => {
  assert.throws(() => parseFile(""), /paste/i);
  assert.throws(() => parseFile('{"prompts":[\n{]}'), /Line 2/);
  assert.throws(() => parseFile('{"prompts":[],"prompts":[]}'), /Duplicate/);
  assert.throws(() => parseFile('{"prompts":[{"id":"one","id":"two"}]}'), /Duplicate/);
  assert.throws(() => parseFile('{"prompts":[],"__proto__":{}}'), /Unsupported/);
  assert.throws(() => parseFile('{"prompts":[],"future_feature":true}'), /future_feature/);
  assert.throws(
    () =>
      parseFile(
        pretty({ ...templates.anvil, left_button: { ...templates.anvil.left_button, show: "true" } }),
      ),
    /left_button.show/,
  );
  assert.throws(() => parseFile('{"prompts":[{"type":"sign","id":"x"}]}'), /prompt_text/);
  assert.throws(() => parseFile('{"prompts":[],"post_commands":null}'), /post_commands/);
  assert.throws(() => parseEntry('{"command":"msg"}', "approval_gate"), /id/);
});

test("honors UTF-8 and per-collection limits, falling back to compact JSON when needed", () => {
  assert.throws(() => parseFile("é".repeat(maxBytes / 2 + 1)), /1 MiB/);
  const doc = { entries: [{ ...templates.chat, prompt_text: "a".repeat(maxBytes - 250) }] };
  assert.ok(bytes(pretty(serialize(doc))) > maxBytes);
  assert.ok(bytes(exportText(doc)) <= maxBytes);
  assert.deepEqual(validate(doc), []);
  assert.match(
    validate({ entries: [{ ...templates.chat, prompt_text: "a".repeat(maxBytes) }] })[0].message,
    /1 MiB/,
  );
  const library = {
    entries: Array.from({ length: 257 }, (_, i) => ({ ...templates.chat, id: "chat_" + i })),
  };
  assert.match(validate(library)[0].message, /256/);
});

test("validation is specific to each entry and enforces cross-type unique IDs", () => {
  const lib: Library = {
    entries: [
      { ...templates.chat, id: "my id" },
      { ...templates.item, id: "same", output: "slot" },
      { ...templates.post_command, id: "same", delay_ticks: -1 },
      {
        ...templates.dialog,
        base: { inputs: [{ label: "N", input_type: "number", constraints: [20, 2, 0] }] },
      },
      {
        ...templates.anvil,
        behavior: { timeout: 0 },
        left_button: { ...templates.anvil.left_button, button_icon: "UNKNOWN" },
      },
      {
        ...templates.approval_gate,
        on_deny: { command: "say no", execute_as: "console", delay_ticks: 1 },
      },
      { ...templates.conditional_post_command, if_true: undefined },
    ],
  };
  const issues = validate(lib);
  for (let index = 0; index < lib.entries.length; index++)
    assert.ok(issues.some((e) => e.index === index));
  assert.ok(issues.some((e) => e.index === 2 && e.message.includes("Duplicate")));
  assert.ok(issues.some((e) => e.index === 1 && e.message.includes("slot")));
  assert.equal(uniqueId("same", [...lib.entries, { ...templates.dialog, id: "same_2" }]), "same_3");
});

test("command tags use each lifecycle marker, without exporting an editor-only discriminator", () => {
  assert.equal(reference(templates.anvil), "<@rename_item>");
  assert.equal(reference(templates.post_command), "<!@send_message>");
  assert.equal(
    reference({ ...templates.conditional_post_command, execution_policy: "on_cancel" }),
    "<!!@check_amount>",
  );
  assert.equal(reference(templates.approval_gate), "<!gate:@trade_request>");
  for (const action of [
    templates.post_command,
    templates.approval_gate,
    templates.conditional_post_command,
  ]) {
    assert.ok(!("type" in rawEntry(action)));
  }
});

test("workspace keys follow reordered entries and keep identical drafts separate on reload", () => {
  const command = templates.post_command;
  const original = workspacePage({ entries: [command] });
  const copy = { ...command };
  const duplicates = workspacePage({ entries: [copy, command] }, 0, original);
  assert.equal(duplicates.entryKeys[1], original.entryKeys[0]);
  assert.notEqual(duplicates.entryKeys[0], duplicates.entryKeys[1]);
  const moved = workspacePage({ entries: [command, copy] }, 1, duplicates);
  assert.deepEqual(moved.entryKeys, duplicates.entryKeys.toReversed());
  const refreshed = workspacePage({ entries: [{ ...command }] }, 0, moved);
  assert.ok(!moved.entryKeys.includes(refreshed.entryKeys[0]));
});

test("history merges a continuous edit to one field and keeps at most 80 undo steps", () => {
  const base = workspacePage(starter());
  const a = record({ current: base, past: [], future: [base] }, { ...base, index: 1 }, "id", 10);
  const b = record(a, { ...base, index: 2 }, "id", 100);
  const c = record(b, { ...base, index: 3 }, "text", 150);
  assert.deepEqual(b.past, [base]);
  assert.deepEqual(b.future, []);
  assert.deepEqual(c.past, [base, b.current]);
  let state = record(c, base, "text", 4000);
  assert.equal(state.past.length, 3);
  for (let i = 0; i < 99; i++) state = record(state, base);
  assert.equal(state.past.length, 80);
});

test("sample answers sanitize formatting and validate individual form rows", () => {
  const integer = { ...templates.chat, behavior: { answer_type: "INTEGER" as const } };
  assert.equal(sampleFeedback(integer, "&a{91}").text, "Sample answer · 91");
  assert.deepEqual(sampleFeedback(integer, "&a{91}").answers, ["91"]);
  for (const s of ["+5", "3.0", "2147483648", "-2147483649", "１２３"]) {
    assert.equal(sampleFeedback(integer, s).status, "error");
  }
  assert.equal(sampleFeedback(integer, "-2147483648").status, "ok");
  assert.equal(sampleFeedback(templates.chat, " CANCEL ").status, "cancel");
  assert.equal(sampleFeedback(templates.chat, "x".repeat(257)).status, "error");
  assert.equal(
    sampleFeedback({ ...templates.dialog, sanitize: false }, ["$1", "first\nsecond"]).text,
    "Sample answers · $1 · first second",
  );
  assert.equal(
    sampleFeedback({ ...templates.dialog, behavior: { answer_type: "STRING" } }, ["ok", "   "]).status,
    "error",
  );
  assert.equal(sampleFeedback(templates.confirmation, null).text, "Cancelled");
  assert.equal(sampleFeedback(templates.confirmation, "Confirmed").text, "Confirmed");
});

test("inventory slots, custom controls and selection outputs match the Paper screens", () => {
  const catalog = itemSlots(templates.item, 0);
  assert.equal(catalog[0]?.choice, "minecraft:stone");
  assert.equal(catalog[45]?.action, "prev");
  assert.equal(catalog[52]?.action, "next");
  assert.equal(catalog[53]?.action, "cancel");
  assert.equal(itemSlots({ ...templates.item, source: "hand", output: "slot" }, 0)[4]?.choice, "0");
  const inventory = itemSlots({ ...templates.item, source: "inventory", output: "slot" }, 0);
  assert.equal(inventory[0]?.choice, "9");
  assert.equal(inventory[27]?.choice, "0");
  assert.equal(inventory[45]?.choice, "40");
  assert.equal(inventory[49]?.choice, "39");
  const armor = itemSlots({ ...templates.item, source: "armor", output: "slot" }, 0);
  assert.equal(armor[0]?.name, inventory[0]?.name);
  assert.equal(armor[0]?.choice, undefined);
  assert.equal(armor[27]?.choice, undefined);
  assert.equal(armor[49]?.choice, "39");
  const players = playerSlots(templates.player_ui, 0, "alex");
  assert.equal(players[0]?.choice, "Alex");
  assert.equal(players[1], undefined);
  assert.equal(players[49]?.action, "cancel");
  assert.equal(players[53]?.action, "search");
  const confirmation = confirmationSlots(templates.confirmation);
  assert.equal(confirmation[11]?.action, "confirm");
  assert.equal(confirmation[13]?.lore, templates.confirmation.prompt_text);
  assert.equal(confirmation[15]?.action, "cancel");
});
