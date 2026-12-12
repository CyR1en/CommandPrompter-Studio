import { createServer } from "node:http";
import { isIP } from "node:net";
import { WebSocketServer, WebSocket } from "ws";

// One document (1 MiB) plus a small, authenticated header and GCM tag.
const maxFrame = 1024 * 1024 + 4096;
const maxSockets = 96;
const publicKeySize = 91; // P-256 SubjectPublicKeyInfo
const roomSize = 32;
const minute = 60_000;

export function createRelay(origins) {
  if (!origins.length || origins.some((s) => new URL(s).origin !== s))
    throw new Error("Set STUDIO_ORIGINS to the exact permitted browser origins.");

  const waiting = new Map();
  const peers = new Set();
  const requests = new Map();
  const ws = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    closeTimeout: 2000,
    maxPayload: maxFrame,
    maxFragments: 1024,
    maxBufferedChunks: 2048,
  });

  const server = createServer({ maxHeaderSize: 4096, headersTimeout: 5000 }, (req, res) => {
    res.writeHead(req.method === "GET" && req.url === "/live/health" ? 204 : 404).end();
  });
  server.maxConnections = maxSockets + 16;
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    const host = req.url === "/live/v1/plugin";
    const browser = req.url === "/live/v1/browser";
    const origin = req.headers.origin;
    const reject = () => socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    if (
      req.method !== "GET" ||
      (!host && !browser) ||
      (host ? origin !== undefined : !origins.includes(origin)) ||
      req.headers["sec-websocket-protocol"] !== undefined
    )
      return reject();
    // The private nginx upstream supplies this address. The public relay has no bound host port.
    const address = req.headers["x-studio-client"];
    const ip = isIP(address) ? address : socket.remoteAddress;
    let usage = requests.get(ip);
    if (!usage || usage.reset <= Date.now()) {
      if (!usage && requests.size >= 4096) return reject();
      usage = { count: 0, reset: Date.now() + minute };
      requests.set(ip, usage);
    }
    if (++usage.count > 40 || peers.size >= maxSockets) return reject();
    let active = 0;
    for (const peer of peers) if (peer.ip === ip) active++;
    if (active >= 12) return reject();
    ws.handleUpgrade(req, socket, head, (client) => register(client, ip, host));
  });

  function drop(peer, code = 4400) {
    if (peer.closed) return;
    peer.closed = true;
    if (waiting.get(peer.room) === peer) waiting.delete(peer.room);
    peer.socket.close(code);
    if (peer.partner) drop(peer.partner, code);
  }

  function register(socket, ip, host) {
    const now = Date.now();
    const peer = {
      socket,
      ip,
      host,
      closed: false,
      alive: true,
      expires: now + 10_000,
      reset: now + minute,
      messages: 0,
      bytes: 0,
      room: "",
      partner: null,
    };
    peers.add(peer);
    socket.on("close", () => {
      peers.delete(peer);
      drop(peer, 4401);
    });
    socket.on("error", () => drop(peer, 4400));
    socket.on("pong", () => {
      peer.alive = true;
    });
    socket.on("message", (data, binary) => {
      if (peer.closed) return;
      const now = Date.now();
      if (now > peer.expires) return drop(peer, 4408);
      if (now >= peer.reset) {
        peer.messages = peer.bytes = 0;
        peer.reset = now + minute;
      }
      peer.bytes += data.length;
      if (++peer.messages > 120 || peer.bytes > 20 * maxFrame) return drop(peer, 4429);
      if (!binary || !data.length) return drop(peer);
      if (!peer.room) {
        if (data.length !== roomSize + (host ? 0 : publicKeySize)) return drop(peer);
        peer.room = data.subarray(0, roomSize).toString("hex");
        const other = waiting.get(peer.room);
        if (host) {
          if (other) return drop(peer, 4409);
          waiting.set(peer.room, peer);
          peer.expires = now + 150_000;
          return socket.send(Buffer.of(1));
        }
        if (!other || other.expires < now || other.socket.readyState !== WebSocket.OPEN)
          return drop(peer, 4404);
        // A room is consumed at first join. A replacement peer must pair from scratch.
        waiting.delete(peer.room);
        peer.partner = other;
        other.partner = peer;
        peer.expires = other.expires = now + 64 * minute;
        return other.socket.send(data.subarray(roomSize));
      }
      const to = peer.partner?.socket;
      if (!to || to.readyState !== WebSocket.OPEN || to.bufferedAmount > maxFrame) return drop(peer);
      to.send(data);
    });
  }

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const [ip, u] of requests) if (u.reset <= now) requests.delete(ip);
    for (const peer of peers) {
      if (peer.closed) continue;
      if (!peer.alive || peer.expires < now) {
        drop(peer, 4408);
      } else {
        peer.alive = false;
        peer.socket.ping();
      }
    }
  }, 20_000);
  heartbeat.unref();
  return {
    server,
    stop() {
      clearInterval(heartbeat);
      for (const peer of peers) peer.socket.terminate();
      ws.close();
      server.close();
    },
  };
}

if (import.meta.main) {
  const relay = createRelay(process.env.STUDIO_ORIGINS?.split(",") ?? []);
  relay.server.listen(8081, "0.0.0.0");
  process.once("SIGTERM", () => relay.stop());
  process.once("SIGINT", () => relay.stop());
}
