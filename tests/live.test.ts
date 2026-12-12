import test from "node:test";
import assert from "node:assert/strict";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
} from "node:crypto";
import { exchange, invitationFrom, revisionOf } from "../src/live/connection";
import { changes, fields, importIntoDraft, merge } from "../src/live/changes";
import { type Library, type Preset, parseFile, exportText } from "../src/model";

function prompt(id: string, text = "Hello"): Preset {
  return { id, type: "sign", prompt_text: text };
}
const lib = (...entries: Preset[]): Library => ({ entries });

test("local imports retain unrelated server presets, order and metadata and reject duplicates", () => {
  const current = { ...lib(prompt("keep"), prompt("same")), schema: "server", gates: true };
  const incoming = { ...lib(prompt("same", "New"), prompt("extra")), schema: "other" };
  const draft = importIntoDraft(current, incoming)!;
  assert.deepEqual(draft.library.entries, [prompt("keep"), prompt("same", "New"), prompt("extra")]);
  assert.equal(draft.library.schema, "server");
  assert.equal(draft.library.gates, true);
  assert.equal(draft.matched, 1);
  assert.equal(draft.selected, 1);
  assert.deepEqual(current.entries, [prompt("keep"), prompt("same")]);
  const repeated = lib(prompt("same"), prompt("same"));
  assert.equal(importIntoDraft(current, repeated), undefined);
  assert.equal(importIntoDraft(repeated, incoming), undefined);
});

test("invitations are bounded fingerprints from the same Studio origin", () => {
  const origin = "https://cmdp.cyr1en.dev";
  const value = "A0-z".repeat(8);
  assert.equal(invitationFrom(origin + "/#live=" + value, origin), value);
  assert.equal(invitationFrom("  " + value + "\n", origin), value);
  for (const invalid of [
    origin + "/?live=" + value,
    value + "0",
    value.slice(1),
    origin + ".example/#live=" + value,
    origin + "/#live=" + value + "?test=1",
  ]) {
    assert.equal(invitationFrom(invalid, origin), undefined);
  }
});

test("browser pins the server key, authenticates both directions and rejects replays", async () => {
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pub = pair.publicKey.export({ format: "der", type: "spki" });
  const fingerprint = createHash("sha256").update(pub).digest().subarray(0, 24);
  const handshake = await exchange(fingerprint.toString("base64url"));
  const room = handshake.intro.slice(0, 32);
  const browserPub = handshake.intro.slice(32);
  assert.deepEqual(Buffer.from(room), createHash("sha256").update(fingerprint).digest());
  await assert.rejects(handshake.accept(new Uint8Array(91)), /mismatch/);
  const channel = await handshake.accept(new Uint8Array(pub));
  const secret = diffieHellman({
    privateKey: pair.privateKey,
    publicKey: createPublicKey({ key: Buffer.from(browserPub), format: "der", type: "spki" }),
  });
  const salt = createHash("sha256").update(pub).update(browserPub).digest();
  const key = (role: string) =>
    Buffer.from(hkdfSync("sha256", secret, salt, "cmdp-studio/v1/" + role, 32));
  const hello = Buffer.from(await channel.seal("hello"));
  const iv = Buffer.alloc(12);
  const decipher = createDecipheriv("aes-256-gcm", key("browser"), iv);
  decipher.setAuthTag(hello.subarray(-16));
  assert.equal(
    Buffer.concat([decipher.update(hello.subarray(0, -16)), decipher.final()]).toString(),
    "hello",
  );
  const cipher = createCipheriv("aes-256-gcm", key("plugin"), iv);
  const frame = new Uint8Array(
    Buffer.concat([cipher.update("Private ✅"), cipher.final(), cipher.getAuthTag()]),
  );
  assert.equal(await channel.open(frame), "Private ✅");
  await assert.rejects(channel.open(frame));
  await assert.rejects(channel.open(new Uint8Array(hello)));
  assert.equal(await revisionOf("語\n"), createHash("sha256").update("語\n").digest("hex"));
});

test("review shows removals, nested fields, order and console action changes", () => {
  const a = prompt("a");
  const b = prompt("b");
  const c = prompt("c");
  const modified = { ...a, behavior: { sensitive: true } } as Preset;
  const action: Preset = {
    id: "reward",
    type: "post_command",
    command: "say Hello",
    execute_as: "console",
    execution_policy: "on_complete",
  };
  const delta = changes(lib(a, b, c), lib(b, modified, action));
  assert.equal(delta.actions, true);
  assert.equal(delta.reordered, true);
  assert.equal(delta.count, 4);
  assert.equal(fields(delta.entries[0])[0].name, "behavior");
  assert.ok(fields(delta.entries[1])[0].after?.includes('"console"'));
  assert.equal(delta.entries.at(-1)?.before?.id, "c");
  assert.equal(changes(lib(a, b), lib(a, b)).count, 0);
});

test("independent changes merge and simultaneous edits or deletions need an explicit choice", () => {
  const first = prompt("first");
  const second = prompt("second");
  const base = lib(first, second);
  const local = lib(prompt("first", "Mine"), second);
  const server = lib(first, prompt("other"));
  const result = merge(base, local, server, new Map());
  assert.equal(result.unresolved, false);
  assert.deepEqual(result.lib.entries, [prompt("first", "Mine"), prompt("other")]);
  const conflict = lib(prompt("first", "Theirs"), second);
  assert.equal(merge(base, local, conflict, new Map()).unresolved, true);
  const keep = merge(base, local, conflict, new Map([["first", "server"]]));
  assert.deepEqual(keep.lib.entries, conflict.entries);
  assert.equal(merge(base, local, lib(second), new Map()).unresolved, true);
  assert.deepEqual(merge(base, local, lib(second), new Map([["first", "draft"]])).lib.entries, [
    second,
    prompt("first", "Mine"),
  ]);
});

test("newer sensitive flags and per-field validators survive editing", () => {
  const source = {
    prompts: [
      {
        id: "form",
        type: "dialog",
        title: "Order",
        behavior: { sensitive: true },
        dialog_type: { type: "confirmation", confirm_action: { label: "Submit" } },
        base: { inputs: [{ label: "Name", input_type: "text", validator: "alias" }] },
      },
    ],
    post_commands: [],
  };
  assert.deepEqual(JSON.parse(exportText(parseFile(JSON.stringify(source)))), source);
});
