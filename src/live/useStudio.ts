import { useEffect, useMemo, useRef, useState } from "react";
import { exportText, type Library } from "../model";
import type { Workspace } from "../workspace";
import { changes } from "./changes";
import {
  invitationFrom,
  LiveConnection,
  revisionOf,
  takeInvitation,
  type ServerMessage,
  type Snapshot,
} from "./connection";

type Panel = "pair" | "session" | "review" | "sync" | "disconnect" | "restore" | null;
type Phase =
  | "offline"
  | "connecting"
  | "verifying"
  | "ready"
  | "refreshing"
  | "publishing"
  | "reviewing"
  | "cancelling";
type State = {
  phase: Phase;
  invitation?: string;
  base?: Snapshot;
  latest?: Snapshot;
  previous?: Library;
  stale?: boolean;
  deadline?: number;
  code?: string;
  reviewUntil?: number;
  error?: string;
  lost?: string;
};
const offline: State = { phase: "offline" };
const invalidLink = "Paste the complete link from this Studio site, including the part after #live=.";
const endReasons: Record<string, string> = {
  expired: "This session expired. Create a new link in the server console.",
  denied: "The approval code didn’t match. Run cmdp studio to create a new link.",
  unavailable: "The server couldn’t open presets.json. Check the console and try again.",
};

export function useStudio(
  ws: Workspace,
  initialLink: string | undefined,
  notify: (text: string, error?: boolean) => void,
  blocked: boolean,
) {
  const [state, set] = useState<State>(offline);
  const [panel, open] = useState<Panel>(null);
  const client = useRef<LiveConnection | null>(null);
  const submitted = useRef<{ lib: Library; digest: string } | null>(null);
  const delta = useMemo(() => state.base && changes(state.base.lib, ws.lib), [state.base, ws.lib]);
  const dirty = !!delta?.count;
  const busy = ["refreshing", "publishing", "cancelling"].includes(state.phase);
  const online = !!state.base && !["offline", "connecting", "verifying"].includes(state.phase);

  function drop() {
    client.current?.close();
    client.current = null;
    submitted.current = null;
  }

  function lost(message: string) {
    const uncertain = !!submitted.current;
    drop();
    const reason = uncertain
      ? "The session ended before confirmation. Reconnect to check the server copy."
      : message;
    set((s) => ({ phase: "offline", base: s.base, previous: s.previous, lost: reason }));
    if (state.base && panel !== "pair") {
      open(null);
      notify("Server disconnected. Your draft is still open in this tab.", true);
    } else open("pair");
  }

  function load(snapshot: Snapshot, lib = snapshot.lib) {
    const index = lib.entries.findIndex((p) => p.id === ws.active?.id);
    if (state.latest && state.base?.instance === snapshot.instance) ws.replace(lib, Math.max(index, 0));
    else ws.reset(lib, Math.max(index, 0));
    set((s) => ({ phase: "ready", base: snapshot, deadline: s.deadline }));
    open(null);
  }

  function receive(message: ServerMessage) {
    const deadline = Date.now() + message.seconds * 1000;
    const phase = state.phase;
    if (message.type === "ended") {
      lost(endReasons[message.reason] || "The server ended this session.");
      return;
    }
    if (message.type === "error" && (phase === "verifying" || phase === "connecting")) {
      lost(message.message);
      return;
    }
    if (message.type === "verify" && phase === "connecting") {
      set((s) => ({ ...s, phase: "verifying", deadline, code: message.code }));
      return;
    }
    if (message.type === "snapshot" && (phase === "verifying" || phase === "refreshing")) {
      set((s) => ({ ...s, deadline }));
      if (
        state.base &&
        message.instance === state.base.instance &&
        message.revision === state.base.revision
      ) {
        set((s) => ({
          ...s,
          phase: "ready",
          base: message,
          deadline,
          stale: false,
          latest: undefined,
          code: undefined,
          error: undefined,
        }));
        open(null);
        notify(
          phase === "verifying"
            ? "Reconnected. Your draft is intact."
            : "You have the latest server copy.",
        );
      } else if (state.base && dirty) {
        set((s) => ({ ...s, phase: "ready", deadline, latest: message, code: undefined, stale: true }));
        open("sync");
      } else {
        load(message);
        notify(
          phase === "verifying" ? "Connected to " + message.server : "Loaded the latest server copy.",
        );
      }
      return;
    }
    if (!state.base || !online) return lost("Unexpected server reply. Create a new link.");
    set((s) => ({ ...s, deadline }));
    switch (message.type) {
      case "active":
        return;
      case "conflict":
        submitted.current = null;
        set((s) => ({
          ...s,
          phase: "ready",
          stale: true,
          latest: undefined,
          error: undefined,
          reviewUntil: undefined,
        }));
        if (panel === "sync") open("review");
        notify("Presets changed on the server. Check the latest copy before publishing.", true);
        return;
      case "review":
        if (phase !== "publishing" || message.revision !== submitted.current?.digest) break;
        set((s) => ({
          ...s,
          phase: "reviewing",
          code: message.code,
          reviewUntil: Date.now() + message.reviewSeconds * 1000,
        }));
        return;
      case "saved": {
        const candidate = submitted.current;
        if (!candidate || candidate.digest !== message.revision) break;
        submitted.current = null;
        const base = {
          ...state.base,
          revision: candidate.digest,
          lib: candidate.lib,
          pendingActions: false,
        };
        // Preserve undo history but start a new group even if typing resumes immediately.
        ws.select(ws.index);
        set({ phase: "ready", base, previous: state.base.lib, deadline });
        open(null);
        notify("Published to " + base.server + ". New prompts use these changes now.");
        return;
      }
      case "cancelled":
      case "error":
        submitted.current = null;
        set((s) => ({
          ...s,
          phase: "ready",
          reviewUntil: undefined,
          code: undefined,
          error: message.type === "error" ? message.message : undefined,
        }));
        if (message.type === "cancelled") open(null);
        return;
    }
    lost("The server reply didn’t match this edit. Reconnect to check the latest copy.");
  }

  // Network callbacks run outside React. Only the current attempt can update the current draft.
  const events = useRef({ receive, lost, blocked });
  events.current = { receive, lost, blocked };

  function pair(value: string, agreed: boolean) {
    if (!agreed || client.current || panel !== "pair") return;
    const invitation = state.invitation ?? invitationFrom(value, location.origin);
    if (!invitation) {
      set((s) => ({ ...s, error: invalidLink }));
      return;
    }
    set((s) => ({ phase: "connecting", base: s.base, previous: s.previous }));
    const connection = new LiveConnection(
      invitation,
      (message) => {
        if (client.current === connection) events.current.receive(message);
      },
      (message) => {
        if (client.current === connection) events.current.lost(message);
      },
    );
    client.current = connection;
  }

  useEffect(() => {
    // Opening an invitation must not join the relay or consume the link before agreement.
    function offer(link: string) {
      const invitation = invitationFrom(link, location.origin);
      set((s) => ({
        ...s,
        invitation,
        error: invitation ? undefined : invalidLink,
        lost: s.base ? s.lost : undefined,
      }));
      open("pair");
    }
    if (initialLink !== undefined) offer(initialLink);
    function hash() {
      const link = takeInvitation();
      if (link !== undefined && !client.current && !events.current.blocked) offer(link);
    }
    function pageHidden() {
      if (client.current) events.current.lost("This tab was closed or suspended.");
    }
    window.addEventListener("hashchange", hash);
    window.addEventListener("pagehide", pageHidden);
    return () => {
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("pagehide", pageHidden);
      drop();
    };
  }, [initialLink]);

  useEffect(() => {
    if (!online) return;
    let last = Date.now();
    function touch(e: Event) {
      if (e.isTrusted && document.visibilityState === "visible" && Date.now() - last >= 45_000) {
        last = Date.now();
        client.current?.send("touch");
      }
    }
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, [online]);

  useEffect(() => {
    const expires = busy ? Date.now() + 25_000 : state.deadline && state.deadline + 2500;
    if (!expires) return;
    const timer = window.setTimeout(
      () => events.current.lost(busy ? "The server didn’t respond in time." : endReasons.expired),
      Math.max(0, expires - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [state.deadline, state.phase, busy]);

  function close() {
    if (busy) return;
    if (state.phase === "reviewing") {
      set((s) => ({ ...s, phase: "cancelling" }));
      client.current?.send("cancel");
      return;
    }
    if (panel === "pair") {
      drop();
      set((s) => ({
        phase: "offline",
        base: s.base,
        previous: s.previous,
        lost: s.base ? s.lost : undefined,
      }));
    }
    open(null);
  }

  async function publish() {
    if (!state.base || !dirty || state.phase !== "ready" || state.stale || !client.current) return;
    const connection = client.current;
    set((s) => ({ ...s, phase: "publishing", error: undefined }));
    const text = exportText(ws.lib);
    try {
      const digest = await revisionOf(text);
      if (connection !== client.current) return;
      submitted.current = { lib: ws.lib, digest };
      connection.send("save " + state.base.revision + "\n" + text);
    } catch {
      lost("Couldn’t verify this edit. Reconnect to try again.");
    }
  }

  function refresh() {
    if (state.phase !== "ready") return;
    if (state.latest) return open("sync");
    set((s) => ({ ...s, phase: "refreshing", error: undefined }));
    client.current?.send("read");
  }

  function disconnect() {
    drop();
    set(offline);
    ws.reset({ entries: [] });
    open(null);
    notify("Back in your local workspace.");
  }

  function show(which: Panel) {
    set((s) => ({ ...s, error: undefined }));
    open(which);
  }

  return {
    ...state,
    online,
    busy,
    dirty,
    delta,
    panel,
    show,
    pair,
    publish,
    refresh,
    close,
    disconnect,
    reviewRevision: submitted.current?.digest.slice(0, 12),
    resolve(lib: Library) {
      if (state.latest) {
        load(state.latest, lib);
        notify("Updated your draft. Review it before publishing.");
      }
    },
    restore() {
      if (state.previous) ws.replace(state.previous);
      open(null);
    },
  };
}

export type Studio = ReturnType<typeof useStudio>;
