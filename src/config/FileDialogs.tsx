import { useMemo, useRef, useState } from "react";
import { Archive, Check, Copy, Download, FileCog, FileUp, TriangleAlert } from "lucide-react";
import { strToU8, zipSync } from "fflate";
import { CodeBox, CodeEditor } from "../components/Canvas";
import { Modal } from "../components/Controls";
import { downloadFile } from "../components/StudioHeader";
import { bytes, maxBytes } from "../model";
import { readYaml, type YamlFile } from "./document";
import { filenames, type Filename } from "./fields";
import { inspectConfig, type Config } from "./validation";
import type { ConfigFiles } from "./useConfig";

type Props = { files: ConfigFiles; close: () => void };

function inspect(sources: string[], files: ConfigFiles) {
  if (!sources.length || (sources.length === 1 && !sources[0].trim())) return {};
  try {
    const next = sources.map((source) => {
      const parsed = readYaml(source);
      return inspectConfig(parsed, files[parsed.file].config.defaults);
    });
    if (next.length === 2 && next[0].file === next[1].file)
      return { error: "Choose one copy of each file." };
    return { next };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Unable to read this YAML." };
  }
}

function Summary({ config }: { config: Config }) {
  const count = config.issues.length;
  return (
    <div className="file-count">
      <FileCog size={16} />
      <code>{config.file}</code>
      {count ? (
        <span className="warn">{count} to fix before export</span>
      ) : (
        <span className="config-valid">
          <Check size={15} />
          Checks passed
        </span>
      )}
    </div>
  );
}

export function ImportConfig({ files, close, apply }: Props & { apply: (next: YamlFile[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [sources, set] = useState<string[]>([]);
  const [dragging, drag] = useState(false);
  const [failure, fail] = useState("");
  const [busy, reading] = useState(false);
  const { next, error } = useMemo(() => inspect(sources, files), [sources, files]);
  async function choose(selected: FileList | null) {
    if (!selected?.length) return;
    const list = Array.from(selected);
    const token = ++request.current;
    fail("");
    set([]);
    if (list.length > 2 || list.some((file) => !file.size || file.size > maxBytes)) {
      reading(false);
      fail("Choose one or two non-empty YAML files, up to 1 MiB each.");
      return;
    }
    reading(true);
    try {
      const values = await Promise.all(
        list.map(async (file) =>
          new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
        ),
      );
      if (token === request.current) {
        if (values.some((text) => !text.trim())) fail("Each file must contain YAML settings.");
        else set(values);
      }
    } catch {
      if (token === request.current) fail("Unable to read the file. Use UTF-8 or paste YAML below.");
    } finally {
      if (token === request.current) reading(false);
    }
  }
  return (
    <Modal
      name="Import configuration"
      wide
      close={close}
      description="Choose config.yml, prompt-config.yml or both. Studio identifies each file by its settings and keeps it in this browser."
    >
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept=".yml,.yaml,application/yaml,text/yaml"
        onChange={(event) => {
          void choose(event.target.files);
          event.target.value = "";
        }}
      />
      <button
        className={"drop-zone" + (dragging ? " dragging" : "")}
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          drag(true);
        }}
        onDragLeave={() => drag(false)}
        onDrop={(event) => {
          event.preventDefault();
          drag(false);
          void choose(event.dataTransfer.files);
        }}
      >
        <FileUp />
        {busy
          ? "Reading files…"
          : sources.length === 2
            ? "Choose different files"
            : "Drop YAML files here or browse"}
      </button>
      {sources.length < 2 && (
        <textarea
          className="import-source"
          aria-label="Paste YAML"
          spellCheck={false}
          placeholder="Or paste one YAML file here…"
          value={sources[0] ?? ""}
          onChange={(event) => {
            request.current++;
            reading(false);
            fail("");
            set([event.target.value]);
          }}
        />
      )}
      {(failure || error) && (
        <p className="inline-error" role="alert">
          <TriangleAlert size={15} />
          {failure || error}
        </p>
      )}
      {next?.map((config) => (
        <Summary config={config} key={config.file} />
      ))}
      {next && (
        <small className="hint">
          Only the listed local {next.length === 1 ? "file changes" : "files change"}. You can undo each
          import until you reload.
        </small>
      )}
      <div className="modal-footer">
        <button type="button" className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || !next}
          onClick={() => next && apply(next)}
        >
          {next
            ? next.length === 2
              ? "Replace both files"
              : "Replace " + next[0].file
            : "Import configuration"}
        </button>
      </div>
    </Modal>
  );
}

export function ExportConfig({
  files,
  file,
  close,
  fix,
  copy,
  done,
}: Props & {
  file: Filename;
  fix: (file: Filename, path: string, name?: string) => void;
  copy: (text: string, note: string) => void;
  done: (message: string) => void;
}) {
  const [scope, select] = useState<Filename | "both">(file);
  const targets = scope === "both" ? filenames.map((key) => files[key].config) : [files[scope].config];
  const problems = targets.flatMap(({ file, issues }) => issues.map((issue) => ({ ...issue, file })));
  const invalid = problems.length > 0;
  const active = targets[0];
  function download() {
    if (invalid) return;
    if (scope === "both") {
      const archive = zipSync(
        Object.fromEntries(targets.map((target) => [target.file, strToU8(target.source)])),
      );
      downloadFile(
        "commandprompter-config.zip",
        new Blob([new Uint8Array(archive)], { type: "application/zip" }),
      );
      done("Exported both configuration files");
    } else {
      downloadFile(scope, new Blob([active.source], { type: "application/yaml;charset=utf-8" }));
      done("Exported " + scope);
    }
  }
  return (
    <Modal name="Export configuration" close={close} wide className="config-export">
      <div className="tabs">
        {filenames.map((key) => (
          <button type="button" key={key} aria-pressed={scope === key} onClick={() => select(key)}>
            {key}
          </button>
        ))}
        <button type="button" aria-pressed={scope === "both"} onClick={() => select("both")}>
          Both files
        </button>
      </div>
      {invalid ? (
        <div className="problems">
          <div className="inline-error">
            <TriangleAlert size={16} />
            Resolve these issues before exporting.
          </div>
          {problems.map(({ file, path, name, message }, index) => (
            <button type="button" key={index} onClick={() => fix(file, path, name)}>
              <strong>
                {path}
                {name && " · " + name}
              </strong>
              {message}
            </button>
          ))}
        </div>
      ) : (
        <>
          {scope === "both" ? (
            targets.map((config) => <Summary key={config.file} config={config} />)
          ) : (
            <>
              <div className="file-count">
                <Check size={16} />
                Checks passed · {bytes(active.source).toLocaleString("en-US")} bytes
              </div>
              <div className="export-code">
                <CodeBox>
                  <CodeEditor format="yaml" initial={active.source} readOnly label="Exported YAML" />
                </CodeBox>
              </div>
            </>
          )}
          <small className="hint">
            Back up your server files.{" "}
            {scope === "both" ? "Extract both files into" : "Place the download in"}{" "}
            <code>plugins/CommandPrompterPaper/</code> and run <code>/cmdp reload</code>. Reloading ends
            active prompts.
          </small>
        </>
      )}
      <div className="modal-footer">
        {scope !== "both" && (
          <button
            type="button"
            className="secondary"
            disabled={invalid}
            onClick={() => copy(active.source, "YAML copied")}
          >
            <Copy size={15} />
            Copy YAML
          </button>
        )}
        <button type="button" className="primary" disabled={invalid} onClick={download}>
          {scope === "both" ? (
            <>
              <Archive size={16} />
              Download ZIP
            </>
          ) : (
            <>
              <Download size={16} />
              Download file
            </>
          )}
        </button>
      </div>
    </Modal>
  );
}
