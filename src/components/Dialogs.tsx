import { useMemo, useRef, useState } from "react";
import { Check, Copy, Download, FileJson, FileUp, Layers, TriangleAlert } from "lucide-react";
import {
  exportText,
  isPrompt,
  maxBytes,
  parseFile,
  type Library,
  type Kind,
  type Preset,
} from "../model";
import { importIntoDraft } from "../live/changes";
import { actionKinds, kinds, templates, types, uniqueId } from "../templates";
import { checkId, validate } from "../validation";
import { Item } from "../preview/Item";
import { CodeBox, CodeEditor } from "./Canvas";
import { Modal, TextField } from "./Controls";

type Basic = { close: () => void };
type Current = Basic & { lib: Library };

export function NewPreset({
  close,
  lib,
  create,
  action,
}: { create: (k: Kind, id: string) => void; action: boolean } & Current) {
  const [kind, choose] = useState<Kind>(action ? "post_command" : "anvil");
  const [custom, set] = useState<string>();
  const id = custom ?? uniqueId(templates[kind].id, lib.entries);
  const error = checkId(id, kind, lib.entries);
  const actions = actionKinds.includes(kind);
  return (
    <Modal name="New preset" close={close} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!error) create(kind, id);
        }}
        className="new-form"
      >
        <div className="tabs">
          <button type="button" onClick={() => choose("anvil")} aria-pressed={!actions}>
            Prompts
          </button>
          <button type="button" onClick={() => choose("post_command")} aria-pressed={actions}>
            Actions
          </button>
        </div>
        <div className="templates">
          {(actions ? actionKinds : kinds).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)}>
              <span className="list-image">
                <Item name={types[k].icon} size={26} />
              </span>
              <span>
                {types[k].label}
                <small>{types[k].description}</small>
              </span>
              {k === kind && <Check size={15} />}
            </button>
          ))}
        </div>
        <TextField label="Preset ID" mono value={id} change={set} error={error} />
        <div className="modal-footer">
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!!error}>
            Create {actions ? "action" : "preset"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function countLabel(lib: Library) {
  const count = lib.entries.filter(isPrompt).length;
  const actions = lib.entries.length - count;
  return (
    count +
    " prompt" +
    (count === 1 ? "" : "s") +
    " · " +
    actions +
    " action" +
    (actions === 1 ? "" : "s")
  );
}

function inspect(source: string) {
  if (!source.trim()) return {};
  try {
    return { parsed: parseFile(source) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not read that JSON." };
  }
}

export function ImportFile({
  lib,
  close,
  replace,
  local,
}: Current & {
  replace: (lib: Library, index: number) => void;
  local?: { lib: Library; active?: Preset };
}) {
  const [source, set] = useState("");
  const [name, setName] = useState("");
  const [sourceKind, mark] = useState<"preset" | "library">();
  const [error, fail] = useState("");
  const [dragging, drag] = useState(false);
  const [adding, add] = useState(!!local && lib.entries.length > 0);
  const file = useRef<HTMLInputElement>(null);
  const result = useMemo(() => inspect(source), [source]);
  const incoming = result.parsed;
  const collision =
    !local && adding && incoming?.entries.find((p) => lib.entries.some((e) => e.id === p.id));
  const combined = local && adding && incoming ? importIntoDraft(lib, incoming) : undefined;
  const problem =
    error ||
    result.error ||
    (local && adding && incoming && !combined && "Fix duplicate IDs before merging presets.") ||
    (collision
      ? "“" + collision.id + "” is already in your library. Give it a unique ID or choose Replace."
      : "");
  const warnings = incoming ? validate(incoming) : [];
  function loadLocal(source: Library, kind: "preset" | "library") {
    set(exportText(source));
    mark(kind);
    setName(kind === "preset" ? source.entries[0].id : "Local library");
    fail("");
    add(!!lib.entries.length);
  }
  function importHint() {
    if (!local) return "You can undo the import until you reload this page.";
    if (!lib.entries.length) return "Your local library stays unchanged.";
    if (!adding) return "This replaces your entire draft. You can undo the import before publishing.";
    if (combined?.matched)
      return (
        "Updates " +
        combined.matched +
        " matching ID" +
        (combined.matched === 1 ? "" : "s") +
        ". Other presets stay in your draft."
      );
    return "Matching IDs are updated. Other presets stay in your draft.";
  }
  async function readFile(f?: File) {
    if (!f) return;
    mark(undefined);
    set("");
    setName(f.name);
    fail("");
    if (f.size > maxBytes) {
      fail("Files can be up to 1 MiB.");
      return;
    }
    try {
      set(await f.text());
      if (!f.size) fail("This file is empty.");
    } catch {
      fail("This file could not be opened. Try pasting its JSON instead.");
    }
  }
  function apply() {
    if (!incoming || problem) return;
    if (!adding) {
      replace(incoming, 0);
      return;
    }
    if (combined) {
      replace(combined.library, combined.selected);
      return;
    }
    replace(
      {
        schema: lib.schema ?? incoming.schema,
        gates: lib.gates || incoming.gates,
        conditional: lib.conditional || incoming.conditional,
        entries: [...lib.entries, ...incoming.entries],
      },
      lib.entries.length,
    );
  }
  return (
    <Modal
      name="Import presets"
      close={close}
      className={local ? "draft-import" : ""}
      wide
      description={
        local
          ? "Import from this browser or a file. Your server changes only when you publish."
          : "Choose a presets.json file or paste JSON below. Your file stays in this browser."
      }
    >
      {local && (
        <div className="local-import">
          {local.active && (
            <button
              type="button"
              className="secondary"
              aria-label="Use selected local preset"
              aria-pressed={sourceKind === "preset"}
              onClick={() => local.active && loadLocal({ entries: [local.active] }, "preset")}
            >
              <Item name={types[local.active.type].icon} size={24} />
              <span>
                Selected preset<code>{local.active.id}</code>
              </span>
            </button>
          )}
          <button
            type="button"
            className="secondary"
            aria-label="Use local library"
            aria-pressed={sourceKind === "library"}
            disabled={!local.lib.entries.length}
            onClick={() => loadLocal(local.lib, "library")}
          >
            <Layers size={21} />
            <span>
              Local library<small>{countLabel(local.lib)}</small>
            </span>
          </button>
        </div>
      )}
      <input
        hidden
        ref={file}
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          void readFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className={"drop-zone" + (dragging ? " dragging" : "")}
        onClick={() => file.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          drag(true);
        }}
        onDragLeave={() => drag(false)}
        onDrop={(e) => {
          e.preventDefault();
          drag(false);
          void readFile(e.dataTransfer.files[0]);
        }}
      >
        {name ? <FileJson /> : <FileUp />}
        <span>{name || "Drop a JSON file here or browse"}</span>
      </button>
      <textarea
        className="import-source"
        placeholder={'{\n  "prompts": [],\n  "post_commands": []\n}'}
        aria-label="Paste JSON"
        value={source}
        spellCheck={false}
        onChange={(e) => {
          set(e.target.value);
          mark(undefined);
          setName("");
          fail("");
        }}
      />
      {problem ? (
        <p role="alert" className="inline-error">
          <TriangleAlert size={15} />
          {problem}
        </p>
      ) : (
        incoming && (
          <div className="file-count">
            <Check size={16} />
            {countLabel(incoming)}
            {!!warnings.length && <span className="warn">{warnings.length} to fix before export</span>}
          </div>
        )
      )}
      {!!lib.entries.length && (
        <div className="import-mode">
          {local && (
            <label>
              <input type="radio" name="method" checked={adding} onChange={() => add(true)} />
              Merge into draft
            </label>
          )}
          <label>
            <input type="radio" name="method" checked={!adding} onChange={() => add(false)} />
            {local ? "Replace entire draft" : "Replace library"}
          </label>
          {!local && (
            <label>
              <input type="radio" name="method" checked={adding} onChange={() => add(true)} />
              Add to library
            </label>
          )}
        </div>
      )}
      <small className="hint">{importHint()}</small>
      <div className="modal-footer">
        <button type="button" className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={!incoming || !!problem || (adding && !incoming.entries.length)}
          onClick={apply}
        >
          {!lib.entries.length
            ? "Import presets"
            : local
              ? adding
                ? "Merge presets"
                : "Replace draft"
              : adding
                ? "Add presets"
                : "Replace library"}
        </button>
      </div>
    </Modal>
  );
}

export function ExportFile({
  lib,
  index,
  close,
  fix,
  copy,
  download,
}: Current & {
  index: number;
  fix: (index: number) => void;
  copy: (s: string, note?: string) => void;
  download: (s: string) => void;
}) {
  const [only, scope] = useState(false);
  const doc = only ? { schema: lib.schema, entries: [lib.entries[index]] } : lib;
  const problems = validate(doc);
  const json = exportText(doc);
  const invalid = problems.length > 0;
  return (
    <Modal
      name="Export presets"
      close={close}
      wide
      description="Download a presets.json file for CommandPrompter."
    >
      {lib.entries.length > 1 && (
        <div className="tabs">
          <button type="button" aria-pressed={!only} onClick={() => scope(false)}>
            Entire library
          </button>
          <button type="button" aria-pressed={only} onClick={() => scope(true)}>
            Selected preset only
          </button>
        </div>
      )}
      {invalid ? (
        <div className="problems">
          <div className="inline-error">
            <TriangleAlert size={16} />
            Resolve these issues before exporting.
          </div>
          {problems.map((problem, i) => (
            <button type="button" key={i} onClick={() => fix(only ? index : problem.index)}>
              <strong>{doc.entries[problem.index]?.id || "File"}</strong>
              {problem.message}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="file-count">
            <Check size={16} />
            {countLabel(doc)}
          </div>
          <div className="export-code">
            <CodeBox>
              <CodeEditor label="Exported JSON" initial={json} readOnly />
            </CodeBox>
          </div>
          <small className="hint">
            Back up your server’s presets.json before replacing it. Run <code>/cmdp reload</code> to
            apply changes.
          </small>
        </>
      )}
      <div className="modal-footer">
        <button
          type="button"
          className="secondary"
          onClick={() => copy(json, "JSON copied")}
          disabled={invalid}
        >
          <Copy size={15} />
          Copy JSON
        </button>
        <button type="button" className="primary" disabled={invalid} onClick={() => download(json)}>
          <Download size={16} />
          Download file
        </button>
      </div>
    </Modal>
  );
}

export function Confirm({
  name,
  description,
  button,
  done,
  close,
  danger = false,
}: Basic & { name: string; description: string; button: string; done: () => void; danger?: boolean }) {
  return (
    <Modal {...{ name, description, close }}>
      <div className="modal-footer">
        <button type="button" className="secondary" onClick={close}>
          Cancel
        </button>
        <button type="button" className={danger ? "destructive" : "primary"} onClick={done}>
          {button}
        </button>
      </div>
    </Modal>
  );
}

export function Shortcuts({ close, server, config }: Basic & { server?: boolean; config?: boolean }) {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  const rows = [
    [config ? "Search settings" : "Search presets", "/"],
    ...(config ? [] : [["New preset", "N"]]),
    [config ? "Import configuration" : "Import presets", mod, "O"],
    [config ? "Export configuration" : server ? "Review server changes" : "Export presets", mod, "S"],
    ["Undo", mod, "Z"],
    ["Redo", mod, "Shift", "Z"],
    ["Keyboard shortcuts", "?"],
    ["Close dialog", "Esc"],
  ];
  return (
    <Modal close={close} name="Keyboard shortcuts">
      <div className="shortcuts">
        {rows.map(([label, ...keys]) => (
          <div key={label}>
            {label}
            <span>
              {keys.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
