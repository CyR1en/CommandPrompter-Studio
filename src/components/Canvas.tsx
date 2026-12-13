import { lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Braces,
  Check,
  ChevronDown,
  CodeXml,
  Eye,
  Focus,
  ImagePlus,
  ImageIcon,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Shrink,
  Terminal,
  TriangleAlert,
  X,
  CircleSlash,
} from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import * as Dialog from "@radix-ui/react-dialog";
import { isPrompt, parseEntry, pretty, rawEntry, reference, type Preset, type Prompt } from "../model";
import { titleCase, types } from "../templates";
import { Stage, type Scene, type Settings } from "../preview/Stage";
import { LocalPreview, PreviewSession } from "../preview/Session";
import { sampleFeedback, type SampleFeedback, type SampleValue } from "../preview/answers";
import { IconButton, Material, Switch } from "./Controls";
import { PackButton, PackControls } from "./PackControls";
import { CopyButton } from "./Library";

export const CodeEditor = lazy(() => import("./CodeEditor"));
export function CodeBox({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="loading">Opening editor…</div>}>{children}</Suspense>;
}
type Copy = (s: string, note?: string) => void;
export type CodeDraft = { source: string; text: string };
const scenes: Record<Scene, string> = { alpine: "Sunset Lake", plains: "Plains", grid: "Grid" };
const sceneKeys: Scene[] = ["alpine", "plains", "grid"];

function SceneOptions({
  settings,
  change,
  anvil,
}: {
  settings: Settings;
  change: (next: Settings) => void;
  anvil: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  function replace(next?: File) {
    if (!next) return;
    if (!["image/png", "image/webp", "image/jpeg"].includes(next.type) || next.size > 8 * 1024 * 1024) {
      setError("Use a PNG, WebP or JPEG up to 8 MiB.");
      return;
    }
    const custom = URL.createObjectURL(next);
    const image = new Image();
    image.onload = () => {
      setError("");
      change({ ...settings, custom });
    };
    image.onerror = () => {
      URL.revokeObjectURL(custom);
      setError("Unable to read this image.");
    };
    image.src = custom;
  }
  return (
    <Popover.Root>
      <Popover.Trigger
        className="glass scene-button"
        aria-label="Preview settings"
        title="Preview settings"
      >
        <ImageIcon size={15} />
        <span>{settings.custom ? "Custom" : scenes[settings.scene]}</span>
        <ChevronDown size={14} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="top"
          sideOffset={8}
          collisionPadding={10}
          className="popup scene-options"
        >
          <h4>Preview settings</h4>
          <div className="scenes">
            {sceneKeys.map((scene) => (
              <button
                type="button"
                key={scene}
                aria-pressed={!settings.custom && settings.scene === scene}
                onClick={() => {
                  change({ ...settings, scene, custom: undefined });
                  setError("");
                }}
              >
                <i
                  className={scene === "grid" ? "dot-grid" : ""}
                  style={scene === "grid" ? undefined : { backgroundImage: "url(/" + scene + ".webp)" }}
                />
                {scenes[scene]}
              </button>
            ))}
          </div>
          <input
            ref={file}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              replace(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button type="button" className="secondary" onClick={() => file.current?.click()}>
            <ImagePlus size={15} />
            Use my screenshot
          </button>
          {error && <small className="field-error">{error}</small>}
          <Switch
            label="Show sample inventory"
            on={!settings.empty}
            change={(v) => change({ ...settings, empty: !v })}
          />
          {anvil && (
            <Material
              label="Server result item"
              value={settings.resultItem}
              change={(resultItem) => change({ ...settings, resultItem })}
            />
          )}
          <PackControls />
          <small>Java Edition 26.1.2 · Preview settings stay out of your exported file.</small>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
function SampleCommand({ p, hidden }: { p: Exclude<Preset, Prompt>; hidden: boolean }) {
  const [value, set] = useState("25");
  if (hidden || p.type === "approval_gate") return null;
  const conditional = p.type === "conditional_post_command";
  return (
    <div className="sample-action">
      <div className="action-icon">
        <Terminal size={26} />
      </div>
      <h2>Command preview</h2>
      <p>Preview simple answer placeholders. Conditions and commands run only on your server.</p>
      <label className="control">
        <span className="field-name">Sample answers · one per line</span>
        <span className="field multiline">
          <textarea value={value} onChange={(e) => set(e.target.value)} rows={2} />
        </span>
      </label>
      {conditional && (
        <div>
          <small>Condition</small>
          <code>{p.condition}</code>
        </div>
      )}
      {(conditional ? [p.if_true, p.if_false] : [p]).map(
        (a, i) =>
          a && (
            <div key={i}>
              <small>
                {conditional ? (i ? "If false · " : "If true · ") : ""}
                {titleCase(a.execute_as)} · {a.delay_ticks ?? 0} ticks
              </small>
              <code>
                {a.command.replace(/\{(player|input(?::\d+)?|\d+)\}/gi, (s: string, key: string) => {
                  const parts = value.split("\n");
                  if (key.toLowerCase() === "player") return "Steve";
                  if (key.toLowerCase() === "input") return parts.join(" ");
                  return parts[key.includes(":") ? Number(key.split(":")[1]) - 1 : Number(key)] ?? s;
                })}
              </code>
            </div>
          ),
      )}
    </div>
  );
}
export function Canvas({
  p,
  copy,
  set,
  code,
  draft,
  showTitle,
  stopTitle,
  sessionKey,
  previewLabel = "Live",
}: {
  p: Preset;
  copy: Copy;
  set: (p: Preset) => void;
  code: CodeDraft | null;
  draft: (v: CodeDraft | null) => void;
  showTitle: boolean;
  stopTitle: () => void;
  sessionKey: string;
  previewLabel?: string;
}) {
  const local = useContext(LocalPreview);
  const preview = useMemo(() => local?.preview(p), [local, p]);
  const prompt = preview?.prompt ?? p;
  const referenceTag = local === null ? null : reference(p, local?.delimiters);
  const resultItem = local?.resultItem ?? "paper";
  const [settings, change] = useState<Settings>({
    scene: "alpine",
    empty: false,
    resultItem,
    zoom: 100,
  });
  useEffect(
    () =>
      change((previous) =>
        previous.resultItem === resultItem ? previous : { ...previous, resultItem },
      ),
    [resultItem],
  );
  const [result, feedback] = useState<SampleFeedback>();
  const [expanded, expand] = useState<"test" | "fullscreen" | false>(false);
  const testButton = useRef<HTMLButtonElement>(null);
  const fullScreenButton = useRef<HTMLButtonElement>(null);
  const [reset, restart] = useState(0);
  const [error, setError] = useState("");
  const zoom = settings.zoom;
  const visual = isPrompt(p) || p.type === "approval_gate";
  useEffect(
    () => () => {
      if (settings.custom) URL.revokeObjectURL(settings.custom);
    },
    [settings.custom],
  );
  useEffect(() => {
    feedback(undefined);
    setError("");
  }, [p, sessionKey, local]);
  function answer(value: SampleValue) {
    feedback(sampleFeedback(prompt, value, preview?.defaults));
  }
  function apply() {
    if (!code) return;
    try {
      set(parseEntry(code.text, p.type));
      setError("");
      draft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid JSON");
    }
  }
  const dirty = code && code.source !== code.text;
  function scene() {
    const overlay = !(
      p.type === "chat" ||
      p.type === "approval_gate" ||
      p.type === "dialog" ||
      (p.type === "confirmation" && (p.mode?.toLowerCase() ?? "gui") !== "gui")
    );
    const bar = (
      <div className="scene-controls">
        <SceneOptions settings={settings} change={change} anvil={p.type === "anvil"} />
        <div className="glass zoom">
          <IconButton
            label="Zoom out"
            onClick={() => change({ ...settings, zoom: zoom - 25 })}
            disabled={zoom <= 50}
          >
            <Minus size={14} />
          </IconButton>
          <button type="button" onClick={() => change({ ...settings, zoom: 100 })} title="Reset zoom">
            {zoom}%
          </button>
          <IconButton
            label="Zoom in"
            onClick={() => change({ ...settings, zoom: zoom + 25 })}
            disabled={zoom >= 175}
          >
            <Plus size={14} />
          </IconButton>
        </div>
        <div className="glass more-preview">
          <PackButton />
          <IconButton
            label="Reset preview"
            onClick={() => {
              feedback(undefined);
              stopTitle();
              restart(reset + 1);
              change({ ...settings, zoom: 100 });
            }}
          >
            <RotateCcw size={15} />
          </IconButton>
          <IconButton
            ref={fullScreenButton}
            label={expanded ? "Exit full screen" : "Full screen"}
            onClick={() => expand(expanded ? false : "fullscreen")}
          >
            {expanded ? <Shrink size={16} /> : <Maximize2 size={15} />}
          </IconButton>
        </div>
      </div>
    );
    const preview = (
      <div className={"scene " + (overlay ? "with-overlay" : "with-bar")}>
        <Stage p={prompt} settings={settings} reset={reset} answer={answer} showTitle={showTitle}>
          {overlay && !result && !showTitle && (
            <span className={"live glass" + (previewLabel === "Draft" ? " draft" : "")}>
              <i />
              {local ? "Local config" : previewLabel}
            </span>
          )}
          {result && !showTitle && (
            <button
              className={"sample-result glass " + result.status}
              onClick={() => feedback(undefined)}
              type="button"
            >
              {result.status === "ok" ? (
                <Check size={16} />
              ) : result.status === "error" ? (
                <TriangleAlert size={16} />
              ) : (
                <CircleSlash size={16} />
              )}
              <span role="status" title={result.text}>
                {result.text}
              </span>
              <X size={14} />
            </button>
          )}
          {showTitle && (
            <button type="button" className="intro-exit glass" onClick={stopTitle}>
              Skip title
            </button>
          )}
          {overlay && bar}
        </Stage>
        {!overlay && bar}
      </div>
    );
    if (!expanded) return preview;
    return (
      <Dialog.Root open onOpenChange={() => expand(false)}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim" />
          <Dialog.Content
            className="theater"
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              const opener = expanded === "test" ? testButton : fullScreenButton;
              opener.current?.focus({ preventScroll: true });
            }}
          >
            <Dialog.Title className="sr-only">Test prompt</Dialog.Title>
            {preview}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <main className="canvas">
      <div className="canvas-header">
        <div className="canvas-name">
          <h1 title={p.id}>{titleCase(p.id) || "Untitled"}</h1>
          <span className="type-badge">{types[p.type].label}</span>
        </div>
        <div className="mode-switch">
          <button
            type="button"
            aria-pressed={!code}
            onClick={() => {
              if (dirty) apply();
              else draft(null);
            }}
          >
            <Eye size={16} />
            Preview
          </button>
          <button
            type="button"
            aria-pressed={!!code}
            onClick={() => {
              if (!code) {
                const source = pretty(rawEntry(p));
                draft({ source, text: source });
                setError("");
              }
            }}
          >
            <Braces size={16} />
            JSON
          </button>
        </div>
      </div>
      {code && (
        <div className="code-pane">
          <div className="code-bar">
            <span>
              <Braces size={16} />
              {p.id || "Untitled"}
            </span>
            <CopyButton label="Copy JSON" copy={() => copy(code.text, "JSON copied")} />
          </div>
          <CodeBox>
            <CodeEditor
              label="Preset JSON"
              initial={code.source}
              change={(text) => {
                draft({ ...code, text });
                setError("");
              }}
            />
          </CodeBox>
          {error && (
            <p role="alert" className="code-error">
              <TriangleAlert size={15} />
              {error}
            </p>
          )}
          <div className="code-footer">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setError("");
                draft(null);
              }}
            >
              {dirty ? "Discard edits" : "Back to preview"}
            </button>
            <button type="button" className="primary" disabled={!dirty} onClick={apply}>
              <Check size={15} />
              Apply JSON
            </button>
          </div>
        </div>
      )}
      {visual ? (
        <PreviewSession
          key={sessionKey}
          preset={prompt}
          defaults={preview?.defaults}
          reset={reset}
          onEdit={() => feedback(undefined)}
        >
          {(!code || expanded) && scene()}
        </PreviewSession>
      ) : (
        <SampleCommand key={sessionKey} p={p} hidden={!!code} />
      )}
      <div className="reference">
        <span>
          <CodeXml size={17} />
          Preset tag
        </span>
        <div>
          {referenceTag === null ? (
            "Loading…"
          ) : (
            <>
              <code>{referenceTag}</code>
              <CopyButton label="Copy preset tag" copy={() => copy(referenceTag, "Preset tag copied")} />
            </>
          )}
        </div>
        {visual && (
          <button className="test-button" type="button" ref={testButton} onClick={() => expand("test")}>
            <Focus size={16} />
            Test prompt
          </button>
        )}
      </div>
    </main>
  );
}
