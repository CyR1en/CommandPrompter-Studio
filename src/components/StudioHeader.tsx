import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ChevronDown,
  CircleAlert,
  CirclePlay,
  CloudOff,
  Download,
  HardDrive,
  House,
  Keyboard,
  Layers,
  PanelLeft,
  Redo2,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
  Upload,
} from "lucide-react";
import { IconButton, Tip } from "./Controls";
import { Tutorial } from "./Tutorial";

const compact = "(max-width: 1080px)";

export function useNarrowLayout() {
  const [narrow, set] = useState(() => matchMedia(compact).matches);
  useEffect(() => {
    const mq = matchMedia(compact);
    const changed = () => set(mq.matches);
    mq.addEventListener("change", changed);
    return () => mq.removeEventListener("change", changed);
  }, []);
  return narrow;
}

type HeaderProps = {
  configuration?: boolean;
  switchWorkspace: () => void;
  workspace: { saved: boolean; canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  dirty: boolean;
  browse?: () => void;
  menu: ReactNode;
  shortcuts: () => void;
  server?: ReactNode;
  publish?: ReactNode;
  importFile: () => void;
  exportFile: () => void;
};

export function StudioHeader({
  configuration = false,
  switchWorkspace,
  workspace: ws,
  dirty,
  browse,
  menu,
  shortcuts,
  server,
  publish,
  importFile,
  exportFile,
}: HeaderProps) {
  const format = configuration ? "YAML" : "JSON";
  const files = configuration ? "configuration" : "presets";
  const [tutorial, showTutorial] = useState(false);
  const brand = useRef<HTMLButtonElement>(null);
  return (
    <header className="topbar">
      {browse && (
        <IconButton
          label={configuration ? "Browse settings" : "Browse presets"}
          disabled={dirty}
          onClick={browse}
        >
          <PanelLeft size={19} />
        </IconButton>
      )}
      <Menu.Root>
        <Menu.Trigger
          type="button"
          ref={brand}
          className="brand"
          aria-label="CommandPrompter workspace options"
        >
          <img src="/mark.svg" width={33} height={33} alt="" />
          <strong>CommandPrompter</strong>
          <ChevronDown size={14} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="popup menu" sideOffset={10} align="start" collisionPadding={10}>
            {!dirty && (
              <>
                {menu}
                <Menu.Separator />
                <Menu.Item asChild className="menu-item">
                  <a href="/">
                    <House /> Studio home
                  </a>
                </Menu.Item>
                <Menu.Item className="menu-item" onSelect={() => showTutorial(true)}>
                  <CirclePlay /> Guided tutorial
                </Menu.Item>
                <Menu.Item className="menu-item" onSelect={shortcuts}>
                  <Keyboard /> Keyboard shortcuts
                </Menu.Item>
                <Menu.Separator />
              </>
            )}
            <Menu.Item asChild className="menu-item">
              <a href="/legal/#privacy" target="_blank" rel="noopener noreferrer">
                <ShieldCheck /> Privacy Policy
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Menu.Item>
            <Menu.Item asChild className="menu-item">
              <a href="/legal/#terms" target="_blank" rel="noopener noreferrer">
                <ScrollText /> Terms of Service
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {tutorial && <Tutorial trigger={brand} close={() => showTutorial(false)} />}
      <nav className="workspace-nav" aria-label="Studio workspace">
        <button
          type="button"
          aria-label="Presets"
          title="Presets"
          aria-pressed={!configuration}
          disabled={dirty}
          onClick={configuration ? switchWorkspace : undefined}
        >
          <Layers size={16} /> <span>Presets</span>
        </button>
        <button
          type="button"
          title="Configuration"
          aria-pressed={configuration}
          disabled={dirty}
          onClick={configuration ? undefined : switchWorkspace}
        >
          <SlidersHorizontal size={16} />{" "}
          <span>
            Config<span>uration</span>
          </span>
        </button>
      </nav>
      {server}
      <div className="toolbar">
        {(!publish || dirty) && (
          <Tip
            text={
              dirty
                ? "Apply or discard your " + format + " edits to continue."
                : ws.saved
                  ? "Stored in this browser. Export a file to use it on your server."
                  : "Storage unavailable. Export your work before leaving."
            }
          >
            <span className={"save-state" + (!ws.saved || dirty ? " warn" : "")} tabIndex={0}>
              {dirty ? (
                <>
                  <CircleAlert />
                  Unsaved {format}
                </>
              ) : ws.saved ? (
                <>
                  <HardDrive /> Saved locally
                </>
              ) : (
                <>
                  <CloudOff /> Unable to save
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
          onClick={importFile}
          aria-label="Import"
          title={"Import " + files}
        >
          <Upload size={16} />
          <span>Import</span>
        </button>
        <button
          type="button"
          className={(publish ? "secondary" : "primary") + " export"}
          disabled={dirty}
          onClick={exportFile}
          aria-label="Export"
          title={"Export " + files}
        >
          <Download size={16} />
          <span>Export</span>
        </button>
        {publish}
      </div>
    </header>
  );
}
