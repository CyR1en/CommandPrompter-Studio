import { z } from "zod";
import { maxBytes, parseFile, type Library } from "../model";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const revision = z.string().regex(/^[0-9a-f]{64}$/);
const seconds = z.int().min(0).max(3600);
const header = z.discriminatedUnion("type", [
  z.object({ type: z.literal("verify"), code: z.string().regex(/^\d{8}$/), seconds }),
  z.object({
    type: z.literal("snapshot"),
    revision,
    server: z.string().max(128),
    instance: z.uuid(),
    pendingActions: z.boolean(),
    seconds,
  }),
  z.object({
    type: z.literal("review"),
    revision,
    code: z.string().regex(/^[0-9a-f]{12}$/),
    reviewSeconds: seconds,
    seconds,
  }),
  z.object({ type: z.literal("saved"), revision, seconds }),
  z.object({ type: z.literal("active"), seconds }),
  z.object({ type: z.literal("cancelled"), seconds }),
  z.object({ type: z.literal("conflict"), seconds }),
  z.object({ type: z.literal("error"), message: z.string().max(512), seconds }),
  z.object({ type: z.literal("ended"), reason: z.string(), seconds }),
]);
type Header = z.infer<typeof header>;
export type Snapshot = Extract<Header, { type: "snapshot" }> & { lib: Library };
export type ServerMessage = Exclude<Header, { type: "snapshot" }> | Snapshot;

export function invitationFrom(text: string, origin: string) {
  let value = text.trim();
  const prefix = origin + "/#live=";
  if (value.startsWith(prefix)) value = value.slice(prefix.length);
  return /^[A-Za-z0-9_-]{32}$/.test(value) ? value : undefined;
}

export function takeInvitation() {
  if (!location.hash.startsWith("#live=")) return;
  const value = location.hash.slice(6);
  history.replaceState(history.state, "", location.pathname + location.search);
  return value;
}

function digest(bytes: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.digest("SHA-256", bytes);
}

export async function revisionOf(text: string) {
  const hash = new Uint8Array(await digest(encoder.encode(text)));
  return Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join("");
}

function nonce(counter: number) {
  const nonce = new Uint8Array(12);
  new DataView(nonce.buffer).setBigUint64(4, BigInt(counter));
  return nonce;
}

// The link authenticates the server's ephemeral public key. Bind both public keys to
// this exchange and derive independent AES keys for the two ordered message streams.
export async function exchange(invitation: string) {
  const fingerprint = Uint8Array.from(atob(invitation.replaceAll("-", "+").replaceAll("_", "/")), (s) =>
    s.charCodeAt(0),
  );
  const room = new Uint8Array(await digest(fingerprint));
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const pair = await crypto.subtle.generateKey(curve, false, ["deriveBits"]);
  const key = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  const intro = new Uint8Array([...room, ...key]);
  async function accept(peer: Uint8Array<ArrayBuffer>) {
    if (peer.length !== 91) throw new Error("Unexpected server key.");
    const hash = new Uint8Array(await digest(peer));
    if (!fingerprint.every((v, i) => v === hash[i])) throw new Error("Server key mismatch.");
    const server = await crypto.subtle.importKey("spki", peer, curve, false, []);
    const shared = await crypto.subtle.deriveBits(
      { name: "ECDH", public: server },
      pair.privateKey,
      256,
    );
    const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
    new Uint8Array(shared).fill(0);
    const salt = await digest(new Uint8Array([...peer, ...key]));
    function derive(role: string, usage: KeyUsage) {
      const info = encoder.encode("cmdp-studio/v1/" + role);
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt, info },
        material,
        { name: "AES-GCM", length: 256 },
        false,
        [usage],
      );
    }
    const encrypt = await derive("browser", "encrypt");
    const decrypt = await derive("plugin", "decrypt");
    let sent = 0;
    let received = 0;
    return {
      seal(text: string) {
        return crypto.subtle.encrypt(
          { name: "AES-GCM", iv: nonce(sent++) },
          encrypt,
          encoder.encode(text),
        );
      },
      async open(frame: Uint8Array<ArrayBuffer>) {
        const clear = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: nonce(received++) },
          decrypt,
          frame,
        );
        return decoder.decode(clear);
      },
    };
  }
  return { intro, accept };
}

async function parseMessage(text: string): Promise<ServerMessage> {
  const split = text.indexOf("\n");
  const metadata = split < 0 ? text : text.slice(0, split);
  if (metadata.length > 4096) throw new Error("Invalid header.");
  const message = header.parse(JSON.parse(metadata));
  if (message.type !== "snapshot") {
    if (split >= 0) throw new Error("Unexpected body.");
    return message;
  }
  const raw = text.slice(split + 1);
  if (split < 0 || (await revisionOf(raw)) !== message.revision) throw new Error("File mismatch.");
  try {
    const lib = parseFile(raw);
    return { ...message, lib };
  } catch (e) {
    const detail = e instanceof Error ? e.message.slice(0, 200) : "Unsupported JSON.";
    throw new DocumentError("Studio can’t safely open this version of presets.json. " + detail);
  }
}

class DocumentError extends Error {}

type Channel = Awaited<ReturnType<Awaited<ReturnType<typeof exchange>>["accept"]>>;
const connectionError =
  "Couldn’t reach the server. Check that the plugin is online and create a fresh link.";
const invalid = "Couldn’t verify the secure connection. Create a new link in your server console.";

// Each attempt owns its socket, timers and keys. Closed sessions are never resumed.
export class LiveConnection {
  private socket?: WebSocket;
  private channel?: Channel;
  private stopped = false;
  private timer?: number;
  private inbound = Promise.resolve();
  private outbound = Promise.resolve();

  constructor(
    invitation: string,
    private receive: (message: ServerMessage) => void,
    private lost: (reason: string) => void,
  ) {
    this.timer = window.setTimeout(() => this.fail(connectionError), 15_000);
    void Promise.resolve()
      .then(() => this.connect(invitation))
      .catch(() => this.fail(connectionError));
  }

  private async connect(invitation: string) {
    if (!window.isSecureContext || !crypto.subtle) {
      this.fail("Open Studio over HTTPS to connect securely.");
      return;
    }
    const handshake = await exchange(invitation);
    if (this.stopped) return;
    const url = new URL("/live/v1/browser", location.origin);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      if (!this.stopped) socket.send(handshake.intro);
    };
    socket.onmessage = (event) => {
      const data: unknown = event.data;
      if (!(data instanceof ArrayBuffer) || data.byteLength > maxBytes + 4096) return this.fail(invalid);
      this.inbound = this.inbound
        .then(async () => {
          if (this.stopped) return;
          const bytes = new Uint8Array(data);
          if (!this.channel) {
            this.channel = await handshake.accept(bytes);
            this.send("hello");
            return;
          }
          const message = await parseMessage(await this.channel.open(bytes));
          if (this.stopped) return;
          window.clearTimeout(this.timer);
          this.receive(message);
        })
        .catch((error) => this.fail(error instanceof DocumentError ? error.message : invalid));
    };
    socket.onclose = ({ code }) => {
      void this.inbound.then(() => {
        const reason =
          code === 4404
            ? "That link expired or was already used. Create a new one with cmdp studio."
            : code === 4408
              ? "The connection timed out. Create a fresh link to reconnect."
              : code === 4429
                ? "Too many requests. Wait a minute and create a new link."
                : code === 4401
                  ? "The server closed this session."
                  : connectionError;
        this.fail(reason);
      });
    };
  }

  send(text: string) {
    this.outbound = this.outbound
      .then(async () => {
        if (this.stopped || !this.channel) return;
        const bytes = await this.channel.seal(text);
        if (this.stopped) return;
        if (this.socket?.readyState !== WebSocket.OPEN) throw new Error("Connection closed.");
        this.socket.send(bytes);
      })
      .catch(() => this.fail(connectionError));
  }

  private fail(reason: string) {
    if (this.stopped) return;
    this.close();
    this.lost(reason);
  }

  close() {
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.socket?.close();
    this.channel = undefined;
  }
}
