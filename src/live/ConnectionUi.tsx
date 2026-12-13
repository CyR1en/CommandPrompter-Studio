import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  Clipboard,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Copy,
  FileClock,
  Link2,
  LoaderCircle,
  LockKeyhole,
  PlugZap,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Timer,
  TriangleAlert,
  Unplug,
} from "lucide-react";
import { Modal, Tip } from "../components/Controls";
import type { Studio } from "./useStudio";

type Props = { live: Studio };
type Action = Props & { disabled: boolean };

export function ServerBadge({ live, disabled }: Action) {
  const [expiring, warn] = useState(false);
  useEffect(() => {
    warn(false);
    if (!live.online || !live.deadline) return;
    const timer = window.setTimeout(() => warn(true), Math.max(0, live.deadline - Date.now() - 60_000));
    return () => window.clearTimeout(timer);
  }, [live.deadline, live.online]);
  const active = !!live.base;
  const label = active ? "Server connection" : "Connect server";
  const text = live.online ? live.base!.server : active ? "Disconnected" : label;
  return (
    <Tip
      text={
        live.base
          ? text + " · Server ID " + live.base.instance.slice(0, 8)
          : "Edit presets on your server"
      }
      side="bottom"
    >
      <button
        type="button"
        aria-label={label}
        className={
          "server-badge" + (active ? (live.online && !expiring ? " connected" : " dropped") : "")
        }
        disabled={disabled}
        onClick={() => live.show(active ? "session" : "pair")}
      >
        {expiring ? (
          <Timer size={15} />
        ) : active ? (
          live.online ? (
            <Server size={15} />
          ) : (
            <CloudOff size={16} />
          )
        ) : (
          <PlugZap size={16} />
        )}
        <span>{expiring ? "Expires soon" : text}</span>
        {active && <ChevronDown size={13} />}
      </button>
    </Tip>
  );
}

function publishState(live: Studio) {
  if (!live.online) return { label: "Reconnect", Icon: PlugZap, style: "primary" };
  if (live.stale) return { label: "Server changed", Icon: RefreshCw, style: "secondary warning" };
  if (live.dirty) return { label: "Review changes", Icon: CloudUpload, style: "primary" };
  if (live.base?.pendingActions)
    return {
      label: "Actions pending",
      Icon: TriangleAlert,
      style: "secondary warning",
      hint: "Some actions in the file aren’t active on the server",
    };
  return {
    label: "In sync",
    Icon: CloudCheck,
    style: "secondary synced",
    hint: "Your draft matches the server file",
  };
}

export function PublishButton({ live, disabled }: Action) {
  const { label, Icon, style, hint } = publishState(live);
  return (
    <Tip side="bottom" text={hint ?? label}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        className={"publish-button " + style}
        onClick={() =>
          live.show(!live.online ? "pair" : live.dirty || live.stale ? "review" : "session")
        }
      >
        <Icon size={16} />
        <span>{label === "Review changes" ? "Publish" : label}</span>
        {live.online && !live.stale && live.dirty && <b>{live.delta?.count}</b>}
      </button>
    </Tip>
  );
}

export function Remaining({ until }: { until?: number }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => set(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!until) return null;
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <span className={"remaining" + (seconds <= 30 ? " warn" : "")} title="Time remaining">
      <Timer size={14} /> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

export function Command({ command }: { command: string }) {
  const code = useRef<HTMLElement>(null);
  const [feedback, set] = useState<"copied" | "select">();
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => set(undefined), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      set("copied");
    } catch {
      if (code.current) window.getSelection()?.selectAllChildren(code.current);
      set("select");
    }
  }
  return (
    <div>
      <div className="console-command">
        <Terminal size={16} />
        <code ref={code}>{command}</code>
        <button
          type="button"
          className={"icon-button" + (feedback === "copied" ? " copied" : "")}
          aria-label="Copy command"
          onClick={copy}
        >
          {feedback === "copied" ? <Check size={16} /> : <Copy size={15} />}
        </button>
      </div>
      <span role="status" className={feedback === "select" ? "hint" : "sr-only"}>
        {feedback === "select"
          ? "Copy the selected command."
          : feedback === "copied"
            ? "Command copied"
            : ""}
      </span>
    </div>
  );
}

function PairArt({ active }: { active: boolean }) {
  return (
    <div className={"pair-art" + (active ? " secure" : "")} aria-hidden="true">
      <div className="pair-icon console-art">
        <i />
        <Terminal size={24} strokeWidth={1.8} />
      </div>
      <span className="pair-line" />
      <div className="pair-shield">{active ? <ShieldCheck size={19} /> : <LockKeyhole size={16} />}</div>
      <span className="pair-line" />
      <div className="pair-icon">
        <img width={36} height={36} alt="" src="/mark.svg" />
      </div>
    </div>
  );
}

export function Message({ text }: { text?: string }) {
  return text ? (
    <p className="live-message" role="alert">
      <TriangleAlert size={16} />
      {text}
    </p>
  ) : null;
}

const pairingPrivacy = (
  <a className="pairing-privacy" href="/legal/#pairing" target="_blank" rel="noopener noreferrer">
    Pairing &amp; privacy <ArrowUpRight size={14} />
    <span className="sr-only"> (opens in a new tab)</span>
  </a>
);

export function PairDialog({ live }: Props) {
  const verifying = live.phase === "verifying";
  const connecting = live.phase === "connecting";
  return (
    <Modal
      className="connection-modal"
      name={
        verifying
          ? "Approve this browser"
          : connecting
            ? "Connecting securely"
            : live.base
              ? "Reconnect server"
              : "Connect a server"
      }
      close={live.close}
    >
      <PairArt active={verifying} />
      {verifying ? (
        <>
          <p className="description">
            Run this command in the same server console to give this tab access to your presets.
          </p>
          <div className="command-label">
            Approval command <Remaining until={live.deadline} />
          </div>
          <Command command={"cmdp studio approve " + live.code} />
          <div className="waiting" role="status">
            <LoaderCircle size={15} /> Waiting for console approval…
          </div>
          <p className="security-note">
            <ShieldCheck size={16} />
            Only approve a code from your own tab. Keep it private.
          </p>
        </>
      ) : connecting ? (
        <div className="waiting" role="status">
          <LoaderCircle size={16} /> Verifying the server key…
        </div>
      ) : (
        <PairForm key={live.invitation} live={live} />
      )}
      {(connecting || verifying) && (
        <div className="modal-footer">
          {pairingPrivacy}
          <button type="button" className="secondary" onClick={live.close}>
            Cancel pairing
          </button>
        </div>
      )}
    </Modal>
  );
}

function PairForm({ live }: Props) {
  const [agreed, setAgreed] = useState(false);
  const [link, setLink] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const [clipboard, explain] = useState(false);
  const [help, showHelp] = useState(false);
  async function paste() {
    try {
      setLink((await navigator.clipboard.readText()).trim());
    } catch {
      explain(true);
    }
    field.current?.focus();
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setAgreed(false);
        live.pair(link, agreed);
      }}
    >
      {live.invitation ? (
        <p className="description">
          Your one-time link is ready. Continue only if you ran <code>cmdp studio</code> in your own
          server console. The link expires after two minutes.
        </p>
      ) : (
        <>
          <p className="description">
            {live.base
              ? "Your draft is still open. Pair again to compare it with the server file."
              : "Edit a separate copy of your server’s presets. Your local library stays untouched."}
          </p>
          <div className="pair-step">
            <b>1</b>
            <div>
              <div className="pair-heading">
                <span>Run in your server console</span>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Server requirements"
                  aria-controls="server-requirements"
                  aria-expanded={help}
                  title="Server requirements"
                  onClick={() => showHelp(!help)}
                >
                  <CircleHelp size={15} />
                </button>
              </div>
              <Command command="cmdp studio" />
              <div hidden={!help} id="server-requirements">
                <small className="hint">
                  Use a CommandPrompterPaper build that includes Studio. Pair from the server console.
                  Players and RCON can’t start a session. The server needs outbound WebSocket access to{" "}
                  <code>{location.host}</code>.
                </small>
              </div>
            </div>
          </div>
          <div className="pair-step">
            <b>2</b>
            <div>
              <label htmlFor="invite">Paste the one-time link</label>
              <div className="field invitation">
                <Link2 size={15} />
                <input
                  ref={field}
                  id="invite"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  maxLength={512}
                  placeholder={location.origin + "/#live=…"}
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    explain(false);
                  }}
                />
                <button
                  type="button"
                  aria-label="Paste from clipboard"
                  className="icon-button"
                  onClick={paste}
                >
                  <Clipboard size={15} />
                </button>
              </div>
              <small className="hint">
                {clipboard ? "Use your device’s paste command here." : "Use the link within 2 minutes."}
              </small>
            </div>
          </div>
        </>
      )}
      <div className="pairing-agreement">
        <input
          id="pair-terms"
          type="checkbox"
          required
          autoComplete="off"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          aria-labelledby="pair-agree pair-terms-title"
        />
        <span>
          <label id="pair-agree" htmlFor="pair-terms">
            I agree to the
          </label>{" "}
          <a href="/legal/#terms" target="_blank" rel="noopener noreferrer">
            <span id="pair-terms-title">Terms of Service</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </span>
      </div>
      <Message text={live.error ?? live.lost} />
      <div className="modal-footer">
        {pairingPrivacy}
        <button type="button" className="secondary" onClick={live.close}>
          Cancel
        </button>
        <button
          type="submit"
          className="primary"
          disabled={!agreed || (!live.invitation && !link.trim())}
        >
          Continue <ArrowRight size={16} />
        </button>
      </div>
    </form>
  );
}

export function SessionDialog({ live }: Props) {
  const { base, online } = live;
  if (!base) return null;
  return (
    <Modal name="Server connection" className="connection-modal" close={live.close} busy={live.busy}>
      <div className={"session-card" + (online ? "" : " offline")}>
        <span>{online ? <Server size={21} /> : <CloudOff size={21} />}</span>
        <div>
          <strong>{base.server}</strong>
          <small>{online ? "Encrypted session" : "Disconnected"}</small>
        </div>
        {online && <Remaining until={live.deadline} />}
      </div>
      <Message text={live.error || (!online ? live.lost : undefined)} />
      {online && base.pendingActions && (
        <div className="live-message caution">
          <TriangleAlert size={16} />
          The file contains action changes that aren’t active yet. Publishing will require console
          approval.
        </div>
      )}
      <p className="description">
        {online
          ? "Access ends after 15 minutes of inactivity or one hour total. Run cmdp studio stop in the console to revoke it at any time."
          : "This copy lives only in this tab. Reconnect or export your draft before leaving."}
      </p>
      <div className="session-info">
        <span>Server ID</span>
        <code>{base.instance.slice(0, 8)}</code>
        <span>Server file</span>
        <code>presets.json</code>
        <span>Revision</span>
        <code>{base.revision.slice(0, 12)}</code>
        <span>Unpublished changes</span>
        <strong>{live.delta?.count}</strong>
      </div>
      {online && (
        <div className="session-tools">
          <button className="secondary" disabled={live.busy} onClick={live.refresh}>
            <RefreshCw size={15} />
            {live.busy ? "Checking…" : live.stale ? "Compare server copy" : "Check for changes"}
          </button>
          {live.previous && (
            <button className="secondary" disabled={live.busy} onClick={() => live.show("restore")}>
              <FileClock size={15} />
              Restore previous draft
            </button>
          )}
        </div>
      )}
      <div className="modal-footer">
        <button
          type="button"
          className="secondary"
          disabled={live.busy}
          onClick={() => (live.dirty ? live.show("disconnect") : live.disconnect())}
        >
          <Unplug size={15} />
          {online ? "Disconnect" : "Leave draft"}
        </button>
        <button
          type="button"
          className="primary"
          disabled={live.busy}
          onClick={() => (online ? live.close() : live.show("pair"))}
        >
          {online ? "Done" : "Reconnect"}
        </button>
      </div>
    </Modal>
  );
}
