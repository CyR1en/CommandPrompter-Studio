import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  Check,
  ChevronDown,
  CircleAlert,
  CloudOff,
  Download,
  FilePlus2,
  HardDrive,
  Layers,
  PanelLeft,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { Canvas, type CodeDraft } from "./components/Canvas";
import { IconButton, Tip } from "./components/Controls";
import { Confirm, ExportFile, ImportFile, NewPreset, Shortcuts } from "./components/Dialogs";
import { Inspector } from "./components/Inspector";
import { LibraryPanel } from "./components/Library";
import { isPrompt, type Kind, type Prompt } from "./model";
import { starter, templates, types } from "./templates";
import { useWorkspace } from "./workspace";
import { validate } from "./validation";
import { PublishButton, ServerBadge } from "./live/ConnectionUi";
import { ServerDialogs } from "./live/Review";
import { useStudio } from "./live/useStudio";

type Panel =
  | "import"
  | "export"
  | "shortcuts"
  | "blank"
  | "restore"
  | { create: boolean }
  | { remove: number }
  | { convert: Kind };
const compact = "(max-width: 1080px)";

function useNarrowLayout() {
  const [narrow, set] = useState(() => matchMedia(compact).matches);
  useEffect(() => {
    const mq = matchMedia(compact);
    const changed = () => set(mq.matches);
    mq.addEventListener("change", changed);
    return () => mq.removeEventListener("change", changed);
  }, []);
  return narrow;
}

function convert(p: Prompt, kind: Kind): Prompt {
  const next = templates[kind];
  if (!isPrompt(next)) return p;
  const { id, behavior, sanitize, title_display } = p;
  const value = { ...next, id, behavior, sanitize, title_display };
  if ("title" in p && p.title && "title" in value) value.title = p.title;
  if ("prompt_text" in p && "prompt_text" in value) {
    value.prompt_text = p.prompt_text;
    if (value.type === "anvil")
      value.left_button = { ...value.left_button, button_text: value.prompt_text };
  }
  return value;
}

export default function App({ invitation }: { invitation?: string }) {
  const local = useWorkspace();
  const remote = useWorkspace(false);
  const [panel, open] = useState<Panel | null>(null);
  const [sheet, drawer] = useState<false | "browse" | "search">(false);
  const [query, filter] = useState("");
  const [toast, notify] = useState<{ text: string; error: boolean }>();
  const narrow = useNarrowLayout();
  const search = useRef<HTMLInputElement>(null);
  const [draft, code] = useState<CodeDraft | null>(null);
  const [intro, play] = useState(0);
  const dirty = !!draft && draft.text !== draft.source;
  const live = useStudio(
    remote,
    invitation,
    (text, error = false) => notify({ text, error }),
    dirty || !!panel || !!sheet,
  );
  const serverMode = !!live.base;
  const ws = serverMode ? remote : local;
  const { lib, index, active } = ws;
  // Only an unfinished draft with duplicate IDs needs the position to distinguish entries.
  const duplicateId = lib.entries.some((entry, i) => i !== index && entry.id === active?.id);
  const sessionKey = [
    live.base?.instance ?? "local",
    active?.type,
    duplicateId ? index : "",
    active?.id,
  ].join(":");
  const changed = useMemo(
    () => live.delta && new Set(live.delta.entries.map((e) => e.id)),
    [live.delta],
  );
  const problems = useMemo(() => validate(lib), [lib]);
  const creating = panel && typeof panel === "object" && "create" in panel ? panel.create : undefined;
  const removing = panel && typeof panel === "object" && "remove" in panel ? panel.remove : undefined;
  const converting =
    panel && typeof panel === "object" && "convert" in panel ? panel.convert : undefined;
  const close = () => open(null);
  const picked = () => {
    if (sheet) window.scrollTo({ top: 0 });
    drawer(false);
    play(0);
    code(null);
  };
  const create = (actions: boolean) => {
    drawer(false);
    open({ create: actions });
  };
  const remove = (idx: number) => {
    drawer(false);
    open({ remove: idx });
  };
  const shortcuts = () => {
    drawer(false);
    open("shortcuts");
  };
  const done = (text: string) => {
    notify({ text, error: false });
    close();
    picked();
    filter("");
  };
  const copy = async (text: string, note = "Copied") => {
    try {
      await navigator.clipboard.writeText(text);
      notify({ text: note, error: false });
    } catch {
      notify({ text: "Clipboard unavailable. Select the text to copy it.", error: true });
    }
  };
  const download = (text: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "presets.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    done("Exported presets.json");
  };
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => notify(undefined), toast.error ? 5000 : 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    play(0);
    code(null);
  }, [active, index]);
  useEffect(() => {
    filter("");
    drawer(false);
    open(null);
  }, [serverMode]);
  useEffect(() => {
    if (!narrow) drawer(false);
  }, [narrow]);
  useEffect(() => {
    if (!intro || !active || !isPrompt(active)) return;
    const ticks = active.title_display?.ticks ?? 70;
    const timer = window.setTimeout(() => play(0), Math.min(2147483647, Math.max(1, ticks) * 50));
    return () => window.clearTimeout(timer);
  }, [intro, active]);
  useEffect(() => {
    if (!dirty && !live.dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, live.dirty]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        panel ||
        live.panel ||
        sheet ||
        document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]')
      )
        return;
      const element = e.target instanceof HTMLElement ? e.target : null;
      const typing = element?.isContentEditable || element?.matches("input,textarea,select");
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (key === "s" || key === "o") {
          e.preventDefault();
          if (dirty) notify({ text: "Apply or discard your JSON edits first.", error: true });
          else if (key === "s" && serverMode)
            live.show(!live.online ? "pair" : live.dirty || live.stale ? "review" : "session");
          else open(key === "s" ? "export" : "import");
        } else if (!typing && !dirty && (key === "z" || key === "y")) {
          e.preventDefault();
          if (e.shiftKey || key === "y") ws.redo();
          else ws.undo();
        }
        return;
      }
      if (e.altKey || typing || dirty) return;
      if (key === "/") {
        e.preventDefault();
        if (narrow) drawer("search");
        else search.current?.focus();
      }
      if (key === "?") {
        e.preventDefault();
        shortcuts();
      }
      if (key === "n") {
        e.preventDefault();
        create(false);
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  const shared = { ws, copy, remove, picked, problems };
  const list = { ...shared, search, query, filter, create, shortcuts, changed };
  return (
    <Tooltip.Provider delayDuration={400} skipDelayDuration={150}>
      <div className={"studio" + (serverMode ? " server-workspace" : "")}>
        <header className="topbar">
          {narrow && (
            <IconButton label="Browse presets" disabled={dirty} onClick={() => drawer("browse")}>
              <PanelLeft size={19} />
            </IconButton>
          )}
          <div className="brand">
            <img src="/mark.svg" width={33} height={33} alt="" />
            <strong>CommandPrompter</strong>
            <span className="slash">/</span>
            <Menu.Root>
              <Menu.Trigger
                type="button"
                className="project"
                disabled={dirty}
                aria-label="Workspace options"
              >
                <span>
                  <span className="project-prefix">Preset </span>Studio
                </span>
                <ChevronDown size={14} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className="popup menu" sideOffset={10} align="start" collisionPadding={10}>
                  <Menu.Item className="menu-item" onSelect={() => open("blank")}>
                    <FilePlus2 />
                    New blank library
                  </Menu.Item>
                  <Menu.Item className="menu-item" onSelect={() => open("restore")}>
                    <RotateCcw />
                    Restore examples
                  </Menu.Item>
                  <Menu.Separator />
                  <Menu.Item className="menu-item" onSelect={shortcuts}>
                    <Layers />
                    Keyboard shortcuts
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
          <ServerBadge live={live} disabled={dirty} />
          <div className="toolbar">
            {(!serverMode || dirty) && (
              <Tip
                text={
                  dirty
                    ? "Apply or discard the JSON changes to continue."
                    : ws.saved
                      ? "Stored in this browser. Export a file to use it on your server."
                      : "Storage unavailable. Export your work before leaving."
                }
              >
                <span className={"save-state" + (!ws.saved || dirty ? " warn" : "")} tabIndex={0}>
                  {dirty ? (
                    <>
                      <CircleAlert />
                      Unsaved JSON
                    </>
                  ) : ws.saved ? (
                    <>
                      <HardDrive />
                      Saved locally
                    </>
                  ) : (
                    <>
                      <CloudOff />
                      Unable to save
                    </>
                  )}
                </span>
              </Tip>
            )}
            <div className="history">
              <IconButton label="Undo" onClick={ws.undo} disabled={dirty || !ws.canUndo}>
                <Undo2 size={17} />
              </IconButton>
              <IconButton label="Redo" onClick={ws.redo} disabled={dirty || !ws.canRedo}>
                <Redo2 size={17} />
              </IconButton>
            </div>
            <button
              type="button"
              className="secondary import"
              disabled={dirty}
              onClick={() => open("import")}
              aria-label="Import"
              title="Import presets"
            >
              <Upload size={16} />
              <span>Import</span>
            </button>
            <button
              type="button"
              className={(serverMode ? "secondary" : "primary") + " export"}
              disabled={dirty}
              onClick={() => open("export")}
              aria-label="Export"
              title="Export presets"
            >
              <Download size={16} />
              <span>Export</span>
            </button>
            {serverMode && <PublishButton live={live} disabled={dirty} />}
          </div>
        </header>
        <div className="workbench">
          {!narrow ? (
            <div className="sidebar" inert={dirty}>
              <LibraryPanel {...list} />
            </div>
          ) : (
            sheet && (
              <Dialog.Root open onOpenChange={() => drawer(false)}>
                <Dialog.Portal>
                  <Dialog.Overlay className="scrim" />
                  <Dialog.Content
                    aria-describedby={undefined}
                    className="drawer"
                    onOpenAutoFocus={(e) => {
                      e.preventDefault();
                      // Opening the drawer by touch shouldn't bring up the keyboard.
                      if (sheet === "browse" && matchMedia("(pointer: coarse)").matches) {
                        if (e.target instanceof HTMLElement) e.target.focus({ preventScroll: true });
                      } else search.current?.focus();
                    }}
                  >
                    <Dialog.Title className="sr-only">Preset library</Dialog.Title>
                    <LibraryPanel {...list} close={() => drawer(false)} />
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>
            )
          )}
          {active ? (
            <>
              <Canvas
                p={active}
                copy={copy}
                set={ws.edit}
                code={draft}
                draft={code}
                showTitle={!!intro}
                stopTitle={() => play(0)}
                sessionKey={sessionKey}
                previewLabel={
                  serverMode
                    ? live.dirty || live.stale || !live.online
                      ? "Draft"
                      : "Server copy"
                    : undefined
                }
              />
              <div className="properties" inert={dirty}>
                <Inspector
                  key={index + "-" + active.type}
                  {...shared}
                  play={() => {
                    play(Date.now());
                    document.querySelector(".canvas")?.scrollIntoView({ block: "start" });
                  }}
                  convert={(k) => open({ convert: k })}
                />
              </div>
            </>
          ) : (
            <main className="empty">
              <img src="/mark.svg" width={54} height={54} alt="" />
              <h1>Start a preset library</h1>
              <p>Create your first prompt or import your server’s presets.json.</p>
              <div>
                <button className="secondary" onClick={() => open("import")}>
                  <Upload size={16} />
                  Import
                </button>
                <button className="primary" onClick={() => create(false)}>
                  <Plus size={16} />
                  New preset
                </button>
              </div>
              <button
                className="link"
                onClick={() => {
                  ws.replace(starter());
                  done("Examples restored");
                }}
              >
                Explore example presets
              </button>
            </main>
          )}
        </div>
      </div>
      {creating !== undefined && (
        <NewPreset
          lib={lib}
          action={creating}
          close={close}
          create={(k, id) => {
            ws.add(k, id);
            done(types[k].label + " created");
          }}
        />
      )}
      {panel === "import" && (
        <ImportFile
          lib={lib}
          local={serverMode ? local : undefined}
          close={close}
          replace={(next, i) => {
            ws.replace(next, i);
            done("Presets imported");
          }}
        />
      )}
      {panel === "export" && (
        <ExportFile
          lib={lib}
          index={index}
          close={close}
          fix={(i) => {
            if (i >= 0) ws.select(i);
            close();
            picked();
            filter("");
          }}
          copy={copy}
          download={download}
        />
      )}
      {panel === "shortcuts" && <Shortcuts close={close} server={serverMode} />}
      {removing !== undefined && (
        <Confirm
          name="Delete preset?"
          description={
            "Remove “" + lib.entries[removing].id + "” from this library? You can undo this change."
          }
          close={close}
          danger
          button="Delete"
          done={() => {
            ws.remove(removing);
            done("Preset deleted");
          }}
        />
      )}
      {converting && active && isPrompt(active) && (
        <Confirm
          name={"Change to " + types[converting].label + "?"}
          description="The ID and behavior will carry over. Fields specific to the current prompt type will be replaced."
          close={close}
          button="Change type"
          done={() => {
            ws.edit(convert(active, converting));
            done("Prompt type changed");
          }}
        />
      )}
      {panel === "blank" && (
        <Confirm
          name="Start a blank library?"
          description={
            serverMode
              ? "This clears your server draft. The server file will stay untouched until you publish. You can undo this change."
              : "This replaces all presets in this browser. You can undo until you reload the page."
          }
          close={close}
          button="Start blank"
          done={() => {
            ws.replace({ entries: [] });
            done("Blank library created");
          }}
        />
      )}
      {panel === "restore" && (
        <Confirm
          name="Restore examples?"
          description="The example library will replace your current presets. You can undo until you reload the page."
          close={close}
          button="Restore examples"
          done={() => {
            ws.replace(starter());
            done("Examples restored");
          }}
        />
      )}
      <ServerDialogs
        live={live}
        lib={lib}
        problems={problems}
        exportDraft={() => {
          live.close();
          open("export");
        }}
        fix={(i) => {
          if (i >= 0) ws.select(i);
          live.close();
          picked();
          filter("");
        }}
      />
      {toast && !live.panel && panel !== "import" && (
        <div className={"toast" + (toast.error ? " toast-error" : "")} role="status">
          {toast.error ? <CircleAlert size={17} /> : <Check size={17} />}
          <span>{toast.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => notify(undefined)}>
            <X size={14} />
          </button>
        </div>
      )}
    </Tooltip.Provider>
  );
}
