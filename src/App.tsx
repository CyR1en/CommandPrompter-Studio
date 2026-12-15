import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Check, CircleAlert, FilePlus2, HardDrive, Plus, RotateCcw, Upload, X } from "lucide-react";
import { downloadFile } from "./download";
import { StudioHeader, useNarrowLayout } from "./components/StudioHeader";
import { Canvas, type CodeDraft } from "./components/Canvas";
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
import { filenames, hasStoredConfig, type Filename } from "./config/files";
import { LocalPreview, type LocalSettings } from "./preview/Session";

type Panel =
  | "import"
  | "export"
  | "shortcuts"
  | "blank"
  | "restore"
  | { create: boolean }
  | { remove: number }
  | { convert: Kind };
const ConfigStudio = lazy(() => import("./config/ConfigStudio"));
const noticeKey = "cmdp.studio.storageNoticeDismissed";

function showStorageNotice() {
  try {
    return localStorage.getItem(noticeKey) !== "1";
  } catch {
    return true;
  }
}

function initialWorkspace() {
  try {
    if (sessionStorage.getItem("cmdp.studio.workspace") === "configuration") return "configuration";
  } catch {
    // Storage is optional.
  }
  return "presets";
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
  const [workspace, setWorkspace] = useState(() =>
    invitation === undefined ? initialWorkspace() : "presets",
  );
  const configuring = workspace === "configuration";
  const [openedConfig, setOpenedConfig] = useState(() => configuring || hasStoredConfig());
  const [settings, setSettings] = useState<LocalSettings | null | undefined>(
    openedConfig ? null : undefined,
  );
  function switchWorkspace() {
    const next = configuring ? "presets" : "configuration";
    setOpenedConfig(true);
    setWorkspace(next);
    window.scrollTo({ top: 0 });
    notify(undefined);
    try {
      sessionStorage.setItem("cmdp.studio.workspace", next);
    } catch {
      // Editing is available without browser storage.
    }
  }
  const local = useWorkspace();
  const remote = useWorkspace(false);
  const [configSaves, setConfigSaves] = useState<Record<Filename, boolean>>();
  const unsaved = useMemo(() => {
    const files: string[] = filenames.filter((name) => configSaves?.[name] === false);
    if (!local.saved) files.unshift("presets.json");
    return files;
  }, [local.saved, configSaves]);
  const [showNotice, setShowNotice] = useState(showStorageNotice);
  const [dismissedWarnings, setDismissedWarnings] = useState<string[]>([]);
  // A dismissal only covers the current failure of the files listed in the warning.
  useEffect(() => {
    setDismissedWarnings((files) =>
      files.length ? files.filter((name) => unsaved.includes(name)) : files,
    );
  }, [unsaved]);
  function dismissNotice() {
    if (unsaved.length) {
      setDismissedWarnings(unsaved);
      return;
    }
    setShowNotice(false);
    try {
      localStorage.setItem(noticeKey, "1");
    } catch {
      // Keep the notice dismissed in this tab if storage is unavailable.
    }
  }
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
    dirty || !!panel || !!sheet || configuring,
  );
  const serverMode = !!live.base;
  const ws = serverMode ? remote : local;
  const { lib, index, active } = ws;
  const sessionKey = [live.base?.instance ?? "local", active?.type, ws.entryKeys[index]].join(":");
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
    downloadFile("presets.json", new Blob([text], { type: "application/json" }));
    done("Exported presets.json");
  };
  const loadExamples = () => {
    ws.replace(starter());
    done("Example presets loaded");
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
    if (!dirty && !live.dirty && !local.hasUnsavedChanges) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, live.dirty, local.hasUnsavedChanges]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        configuring ||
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
  const showStorageMessage = unsaved.length
    ? unsaved.some((name) => !dismissedWarnings.includes(name))
    : showNotice;
  const storageNotice = showStorageMessage && (
    <aside className="storage-notice" aria-label="Browser storage">
      <HardDrive size={16} />
      <p role={unsaved.length ? "alert" : undefined}>
        {unsaved.length
          ? `Automatic saving is unavailable for ${unsaved.join(", ")}. Export your work before leaving.`
          : "Studio automatically saves local presets and settings in this browser."}{" "}
        <a href="/legal/#storage" target="_blank" rel="noopener noreferrer">
          Learn more<span className="sr-only"> about browser storage (opens in a new tab)</span>
        </a>
      </p>
      <button
        type="button"
        className="icon-button"
        onClick={dismissNotice}
        aria-label="Dismiss storage notice"
      >
        <X size={16} />
      </button>
    </aside>
  );
  return (
    <Tooltip.Provider delayDuration={400} skipDelayDuration={150}>
      {openedConfig && (
        <Suspense fallback={configuring && <div className="loading">Opening configuration…</div>}>
          <ConfigStudio
            visible={configuring}
            storageNotice={storageNotice}
            onSaveStatus={setConfigSaves}
            onSettings={setSettings}
            switchWorkspace={switchWorkspace}
            copy={copy}
            report={(text, error = false) => notify({ text, error })}
          />
        </Suspense>
      )}
      <LocalPreview value={serverMode ? undefined : settings}>
        <div hidden={configuring} className={"studio" + (serverMode ? " server-workspace" : "")}>
          <StudioHeader
            workspace={ws}
            switchWorkspace={switchWorkspace}
            dirty={dirty}
            browse={narrow ? () => drawer("browse") : undefined}
            server={<ServerBadge live={live} disabled={dirty} />}
            publish={serverMode && <PublishButton live={live} disabled={dirty} />}
            importFile={() => open("import")}
            exportFile={() => open("export")}
            shortcuts={shortcuts}
            menu={
              <>
                <Menu.Item className="menu-item" onSelect={() => open("blank")}>
                  <FilePlus2 />
                  New blank library
                </Menu.Item>
                <Menu.Item
                  className="menu-item"
                  onSelect={() => (active ? open("restore") : loadExamples())}
                >
                  <RotateCcw />
                  Load example presets
                </Menu.Item>
              </>
            }
          />
          {!serverMode && storageNotice}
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
                    key={sessionKey}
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
                <span className="empty-art" aria-hidden="true">
                  <img src="/minecraft/command_block.png" alt="" />
                  <img src="/minecraft/writable_book.png" alt="" />
                  <img src="/minecraft/spyglass.png" alt="" />
                </span>
                <h1>Create your first preset</h1>
                <p>
                  Build a prompt or import your server’s <code>presets.json</code>.
                </p>
                <div>
                  <button className="primary" onClick={() => create(false)}>
                    <Plus size={16} />
                    New preset
                  </button>
                  <button className="secondary" onClick={() => open("import")}>
                    <Upload size={16} />
                    Import file
                  </button>
                </div>
                <button className="link" onClick={loadExamples}>
                  Load example presets
                </button>
              </main>
            )}
          </div>
        </div>
      </LocalPreview>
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
          name="Load example presets?"
          description="The example library will replace your current presets. You can undo until you reload the page."
          close={close}
          button="Load examples"
          done={loadExamples}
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
