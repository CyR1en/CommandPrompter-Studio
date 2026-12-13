import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  Check,
  ChevronDown,
  CodeXml,
  FileCog,
  RotateCcw,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { CodeBox, CodeEditor } from "../components/Canvas";
import { Confirm, Shortcuts } from "../components/Dialogs";
import { CopyButton } from "../components/Library";
import { StudioHeader, useNarrowLayout } from "../components/StudioHeader";
import { readYaml, sectionLine, YamlSyntaxError } from "./document";
import { filenames, fieldsFor, sections, type Filename, type Section } from "./fields";
import { ImportConfig, ExportConfig } from "./FileDialogs";
import { ConfigForm } from "./Form";
import { FileOverview, Navigation } from "./Navigation";
import { ConfigPreview } from "./Preview";
import type { LocalSettings } from "../preview/Session";
import { localSettings } from "./previewData";
import { useConfig } from "./useConfig";
import "./config.css";

type Props = {
  visible: boolean;
  storageNotice: ReactNode;
  onSaveStatus: (status: Record<Filename, boolean>) => void;
  onSettings: (settings: LocalSettings | undefined) => void;
  switchWorkspace: () => void;
  report: (message: string, error?: boolean) => void;
  copy: (value: string, note: string) => void;
};
type Panel = "import" | "export" | "restore" | "shortcuts" | "browse" | "search";
const selectionKey = "cmdp.studio.config.section";
function initialSection() {
  try {
    const id = sessionStorage.getItem(selectionKey);
    return sections.find((s) => s.id === id) ?? sections[0];
  } catch {
    return sections[0];
  }
}

export default function ConfigStudio({
  visible,
  storageNotice,
  onSaveStatus,
  onSettings,
  switchWorkspace,
  report,
  copy,
}: Props) {
  const files = useConfig(report);
  const generalSaved = files["config.yml"].saved;
  const promptsSaved = files["prompt-config.yml"].saved;
  useLayoutEffect(() => {
    onSaveStatus({ "config.yml": generalSaved, "prompt-config.yml": promptsSaved });
  }, [generalSaved, promptsSaved, onSaveStatus]);
  const general = files["config.yml"].config;
  const prompts = files["prompt-config.yml"].config;
  useLayoutEffect(() => {
    if (!visible) onSettings(localSettings(general, prompts));
  }, [visible, general, prompts, onSettings]);
  const [section, select] = useState(initialSection);
  const [panel, open] = useState<Panel>();
  const [query, filter] = useState("");
  const [yaml, showYaml] = useState(false);
  const [draft, write] = useState<string>();
  const [error, fail] = useState<Error>();
  const narrow = useNarrowLayout();
  const search = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const file = section.file;
  const ws = files[file];
  const { config } = ws;
  const dirty = draft !== undefined && draft !== config.source;
  const drawer = panel === "browse" || panel === "search";
  const close = () => open(undefined);
  const shortcuts = () => open("shortcuts");
  const restore = () => open("restore");
  function visual() {
    showYaml(false);
    write(undefined);
    fail(undefined);
  }
  function apply() {
    if (dirty) {
      try {
        ws.replace(readYaml(draft, file));
        report("Applied " + file);
      } catch (error) {
        fail(error instanceof Error ? error : new Error("Check your YAML."));
        return;
      }
    }
    visual();
  }
  function go(next: Section, path?: string, name?: string) {
    if (dirty) return;
    close();
    filter("");
    visual();
    select(next);
    try {
      sessionStorage.setItem(selectionKey, next.id);
    } catch {
      // A blocked preference store does not prevent editing.
    }
    requestAnimationFrame(() => {
      if (!path) {
        scroll.current?.scrollTo({ top: 0 });
        window.scrollTo({ top: 0 });
        return;
      }
      const entry = name ? document.getElementById("entry-" + name) : null;
      const el = entry ?? document.getElementById("config-" + path);
      el?.scrollIntoView({ block: "center" });
      const input =
        el?.querySelector<HTMLElement>("input,textarea,button.choice") ??
        el?.querySelector<HTMLElement>("button:not(.reset-setting)");
      (input ?? el)?.focus({ preventScroll: true });
    });
  }
  function done(message: string) {
    close();
    report(message);
  }
  useEffect(() => {
    if (!narrow && drawer) open(undefined);
  }, [narrow, drawer]);
  useEffect(() => {
    if (!dirty && generalSaved && promptsSaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, generalSaved, promptsSaved]);
  useEffect(() => {
    if (!visible) return;
    function keyboard(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        panel ||
        document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]')
      )
        return;
      const el = event.target instanceof HTMLElement ? event.target : null;
      const typing = el?.isContentEditable || el?.matches("input,textarea,select");
      const key = event.key.toLowerCase();
      if (event.altKey) return;
      if (event.ctrlKey || event.metaKey) {
        if (key === "s" || key === "o") {
          event.preventDefault();
          if (dirty) report("Apply or discard your YAML edits first.", true);
          else open(key === "s" ? "export" : "import");
        } else if (!typing && !dirty && (key === "y" || key === "z")) {
          event.preventDefault();
          if (event.shiftKey || key === "y") ws.redo();
          else ws.undo();
        }
        return;
      }
      if (typing || dirty) return;
      if (key === "/") {
        event.preventDefault();
        if (narrow) open("search");
        else search.current?.focus();
      }
      if (key === "?") {
        event.preventDefault();
        shortcuts();
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  });
  if (!visible) return null;
  const nav = { section, files, go, search, query, filter, shortcuts };
  return (
    <div className="studio config-studio">
      <StudioHeader
        configuration
        switchWorkspace={switchWorkspace}
        workspace={ws}
        dirty={dirty}
        browse={narrow ? () => open("browse") : undefined}
        shortcuts={shortcuts}
        importFile={() => open("import")}
        exportFile={() => open("export")}
        menu={
          <Menu.Item className="menu-item" onSelect={restore}>
            <RotateCcw /> Restore {file} defaults
          </Menu.Item>
        }
      />
      {storageNotice}
      <div className="config-workbench">
        {!narrow ? (
          <div className="sidebar" inert={dirty}>
            <Navigation {...nav} />
          </div>
        ) : (
          drawer && (
            <Dialog.Root open onOpenChange={close}>
              <Dialog.Portal>
                <Dialog.Overlay className="scrim" />
                <Dialog.Content
                  className="drawer"
                  aria-describedby={undefined}
                  onOpenAutoFocus={(event) => {
                    if (panel === "browse" && matchMedia("(pointer: coarse)").matches) {
                      event.preventDefault();
                      if (event.target instanceof HTMLElement)
                        event.target.focus({ preventScroll: true });
                    }
                  }}
                >
                  <Dialog.Title className="sr-only">Configuration settings</Dialog.Title>
                  <Navigation {...nav} close={close} />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          )
        )}
        <main className="config-main">
          {narrow && (
            <nav className="config-tabs" aria-label="Configuration files">
              {filenames.map((key) => (
                <button
                  type="button"
                  key={key}
                  disabled={dirty}
                  aria-pressed={file === key}
                  onClick={() => go(sections.find((s) => s.file === key) ?? sections[0])}
                >
                  <FileCog size={15} />
                  {key}
                  {!!files[key].config.issues.length && <TriangleAlert size={14} className="warn" />}
                </button>
              ))}
            </nav>
          )}
          <div className="canvas-header">
            <div className="canvas-name">
              <h1>
                {narrow ? (
                  <button type="button" disabled={dirty} onClick={() => open("browse")}>
                    {section.label}
                    <ChevronDown size={17} />
                  </button>
                ) : (
                  section.label
                )}
              </h1>
              {!narrow && <code className="type-badge">{file}</code>}
            </div>
            <div className="mode-switch">
              <button type="button" aria-pressed={!yaml} onClick={apply}>
                <SlidersHorizontal size={15} />
                Visual
              </button>
              <button type="button" aria-pressed={yaml} onClick={() => showYaml(true)}>
                <CodeXml size={16} />
                YAML
              </button>
            </div>
          </div>
          {yaml ? (
            <div className="code-pane">
              <div className="code-bar">
                <span>
                  <FileCog size={16} />
                  {file}
                </span>
                <CopyButton label="Copy YAML" copy={() => copy(draft ?? config.source, "YAML copied")} />
              </div>
              <CodeBox>
                <CodeEditor
                  label="Configuration YAML"
                  format="yaml"
                  initial={config.source}
                  startLine={sectionLine(config, section)}
                  problem={error instanceof YamlSyntaxError ? error.position : undefined}
                  change={(text) => {
                    write(text === config.source ? undefined : text);
                    fail(undefined);
                  }}
                />
              </CodeBox>
              {error && (
                <p className="code-error" role="alert">
                  <TriangleAlert size={15} />
                  {error.message}
                </p>
              )}
              <div className="code-footer">
                <button type="button" className="secondary" onClick={visual}>
                  {dirty ? "Discard edits" : "Back to visual"}
                </button>
                <button type="button" className="primary" disabled={!dirty} onClick={apply}>
                  <Check size={15} />
                  Apply YAML
                </button>
              </div>
            </div>
          ) : (
            <div className="config-scroll" ref={scroll}>
              <div className="config-content">
                <ConfigForm section={section} ws={ws} />
                <aside className="config-aside">
                  <ConfigPreview section={section} files={files} />
                  <FileOverview ws={ws} go={go} restore={restore} />
                </aside>
              </div>
            </div>
          )}
        </main>
      </div>
      {panel === "shortcuts" && <Shortcuts close={close} config />}
      {panel === "restore" && (
        <Confirm
          name={"Restore " + file + " defaults?"}
          button="Restore defaults"
          description={
            "This replaces the entire local " +
            file +
            ", including extra keys and comments. You can undo it until you reload."
          }
          close={close}
          done={() => {
            ws.replace(config.defaults);
            done("Restored " + file + " defaults");
          }}
        />
      )}
      {panel === "import" && (
        <ImportConfig
          files={files}
          close={close}
          apply={(next) => {
            for (const item of next) files[item.file].replace(item);
            const imported = next.find((item) => item.file === file) ?? next[0];
            go(
              [section, ...sections].find((s) => sectionLine(imported, s)) ??
                sections.find((s) => s.file === imported.file) ??
                section,
            );
            report(next.length === 2 ? "Imported both files" : "Imported " + imported);
          }}
        />
      )}
      {panel === "export" && (
        <ExportConfig
          {...{ file, files, copy, close, done }}
          fix={(file, path, name) => {
            const match = fieldsFor(file).find((entry) => entry.field.path === path);
            if (match) go(match.section, path, name);
          }}
        />
      )}
    </div>
  );
}
