import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { WebSocket } from "ws";
import { createRelay } from "./server.mjs";

const origin = "https://cmdp.cyr1en.dev";
async function setup(t) {
  const relay = createRelay([origin]);
  t.after(() => relay.stop());
  relay.server.listen(0, "127.0.0.1");
  await once(relay.server, "listening");
  const endpoint = "ws://127.0.0.1:" + relay.server.address().port + "/live/v1/";
  async function connect(path, options) {
    const client = new WebSocket(endpoint + path, options);
    await once(client, "open");
    assert.equal(client.extensions, "");
    return client;
  }
  const room = randomBytes(32);
  const key = randomBytes(91);
  const plugin = () => connect("plugin");
  const browser = () => connect("browser", { origin });
  async function pair() {
    const a = await plugin();
    const b = await browser();
    a.send(room);
    assert.deepEqual((await once(a, "message"))[0], Buffer.of(1));
    b.send(Buffer.concat([room, key]));
    assert.deepEqual((await once(a, "message"))[0], key);
    return { a, b };
  }
  return { connect, room, key, plugin, browser, pair };
}

test("rejects cross-origin, missing origin, unexpected roles and query strings", async (t) => {
  const { connect } = await setup(t);
  await assert.rejects(connect("browser", { origin: origin + ".invalid" }), /403/);
  await assert.rejects(connect("browser"), /403/);
  await assert.rejects(connect("plugin", { origin }), /403/);
  await assert.rejects(connect("plugin?other=1"), /403/);
  await assert.rejects(connect("admin"), /403/);
});

test("one browser, ordered binary messages, no second join or reconnect", async (t) => {
  const { room, key, pair, browser } = await setup(t);
  const { a, b } = await pair();
  async function cannotJoin() {
    const c = await browser();
    c.send(Buffer.concat([room, key]));
    assert.equal((await once(c, "close"))[0], 4404);
  }
  await cannotJoin();
  const frame = randomBytes(1024 * 1024 + 200);
  a.send(frame);
  assert.deepEqual((await once(b, "message"))[0], frame);
  b.send(key);
  assert.deepEqual((await once(a, "message"))[0], key);
  a.close();
  assert.equal((await once(b, "close"))[0], 4401);
  await cannotJoin();
});

test("no collision, waiting host injection or stranded peer", async (t) => {
  const { plugin, room } = await setup(t);
  const a = await plugin();
  a.send(room);
  await once(a, "message");
  const duplicate = await plugin();
  duplicate.send(room);
  assert.equal((await once(duplicate, "close"))[0], 4409);
  a.send(randomBytes(40));
  assert.equal((await once(a, "close"))[0], 4400);
});

test("rejects malformed frames and limits both payload and message rate", async (t) => {
  const { plugin, pair } = await setup(t);
  for (const bad of ["x".repeat(32), Buffer.of(0), Buffer.alloc(1024 * 1024 + 4097)]) {
    const host = await plugin();
    host.send(bad);
    assert.ok([4400, 1009].includes((await once(host, "close"))[0]));
  }
  const { a, b } = await pair();
  for (let i = 0; i < 121; ++i) a.send(Buffer.of(1));
  assert.equal((await once(b, "close"))[0], 4429);
});
