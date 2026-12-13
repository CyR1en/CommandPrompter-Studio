import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Choice, IconButton, Modal, Switch, TextField } from "../components/Controls";
import { Confirm } from "../components/Dialogs";
import { aliases, screenTypes, type Field } from "./fields";
import { names, parts, type Path } from "./document";
import { checked, type Issue } from "./validation";
import type { ConfigWorkspace } from "./useConfig";

type Props = { ws: ConfigWorkspace; field: Field };

export function ListEditor({
  ws,
  path,
  label,
  warnings = false,
}: {
  ws: ConfigWorkspace;
  path: Path;
  label: string;
  warnings?: boolean;
}) {
  const [draft, type] = useState("");
  const entries = ws.config.values(path);
  const key = parts(path);
  function typed(next: string[]) {
    return warnings
      ? next.map((s) => (/^\d+$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : s))
      : next;
  }
  function commit(source: string) {
    const additions = source
      .split(warnings ? /[,\s]+/ : /[,\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (additions.length) {
      if (ws.config.hasStoredList(path)) ws.edit({ kind: "append", path, values: typed(additions) });
      else ws.edit({ kind: "set", path, value: typed([...entries, ...additions]) });
    }
    type("");
  }
  function remove(index: number) {
    if (ws.config.hasStoredList(path)) ws.edit({ kind: "remove", path: [...key, index] });
    else ws.edit({ kind: "set", path, value: typed(entries.toSpliced(index, 1)) });
  }
  return (
    <div className="control">
      <span className="field-name">{label}</span>
      <div className="field config-list">
        {entries.map((entry, index) => (
          <button key={index} type="button" aria-label={"Remove " + entry} onClick={() => remove(index)}>
            {entry || "Empty"}
            {warnings && "s"} <X size={12} />
          </button>
        ))}
        <input
          aria-label={label}
          autoComplete="off"
          spellCheck={false}
          inputMode={warnings ? "numeric" : "text"}
          placeholder={warnings ? "Add seconds…" : "Add a value…"}
          value={draft}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              commit(draft);
            }
            if (e.key === "Backspace" && !draft && entries.length) remove(entries.length - 1);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (!/[,\r\n]/.test(pasted)) return;
            e.preventDefault();
            const { selectionStart, selectionEnd } = e.currentTarget;
            commit(
              draft.slice(0, selectionStart ?? draft.length) +
                pasted +
                draft.slice(selectionEnd ?? draft.length),
            );
          }}
          onChange={(e) => type(e.target.value)}
        />
        <button
          type="button"
          className="icon-button"
          aria-label={"Add to " + label}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(e) => {
            if (draft) commit(draft);
            else e.currentTarget.parentElement?.querySelector("input")?.focus();
          }}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

function Validator({ ws, name }: { ws: ConfigWorkspace; name: string }) {
  const { config, edit } = ws;
  const at = (key: string) => ["Input-Validation", name, key];
  const input = (key: string) => ({
    value: config.get(at(key)),
    change: (value: string) => edit({ kind: "set", path: at(key), value }),
  });
  return (
    <div className="stack">
      <div className="split">
        <TextField label="Alias" ariaLabel={name + " alias"} mono {...input("Alias")} />
        <TextField
          label="Regex"
          ariaLabel={name + " regex"}
          mono
          placeholder="Optional"
          {...input("Regex")}
        />
      </div>
      <TextField
        label="Error message"
        ariaLabel={name + " error message"}
        format
        {...input("Err-Message")}
      />
      <Switch
        label="Require online player"
        ariaLabel={name + " online player"}
        on={checked(config.get(at("Online-Player")))}
        change={(value) => edit({ kind: "set", path: at("Online-Player"), value })}
      />
      <TextField
        label="JavaScript expression"
        ariaLabel={name + " expression"}
        placeholder="Optional"
        mono
        multiline
        {...input("JS-Expression")}
      />
    </div>
  );
}

type Action = { kind: "create" } | { kind: "rename" | "delete"; name: string };
export function Collection({ ws, field }: Props) {
  const { config, edit } = ws;
  const path = parts(field.path);
  const entries = names(config.doc, path);
  const issuesByName = useMemo(() => {
    const groups = new Map<string, Issue[]>();
    for (const issue of config.issues) {
      if (issue.path !== field.path || issue.name === undefined) continue;
      const group = groups.get(issue.name);
      if (group) group.push(issue);
      else groups.set(issue.name, [issue]);
    }
    return groups;
  }, [config.issues, field.path]);
  const [action, open] = useState<Action>();
  const [name, type] = useState("");
  const label = field.kind === "mappings" ? "mapping" : field.kind === "groups" ? "group" : "validator";
  const clean = name.trim();
  const invalid = entries.includes(clean)
    ? "This name is already in use."
    : field.kind === "mappings" &&
        (aliases.includes(clean.toLowerCase()) ||
          entries.some(
            (key) =>
              key.toLowerCase() === clean.toLowerCase() &&
              (action?.kind !== "rename" || key !== action.name),
          ))
      ? "Use a new prefix. Built-in prefixes are reserved."
      : undefined;
  const close = () => open(undefined);
  function add() {
    if (!clean || invalid || !action) return;
    if (action.kind === "rename") edit({ kind: "rename", path: [...path, action.name], name: clean });
    else
      edit({
        kind: "set",
        path: [...path, clean],
        value:
          field.kind === "validators"
            ? { Alias: clean.toLowerCase().replace(/\s+/g, "_"), Regex: "", "Err-Message": "" }
            : field.kind === "groups"
              ? []
              : "CHAT",
      });
    close();
    requestAnimationFrame(() =>
      document.getElementById("entry-" + clean)?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <div className="config-collection">
      <div className="collection-head">
        <p className="hint">{field.hint}</p>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            type("");
            open({ kind: "create" });
          }}
        >
          <Plus size={15} />
          Add {label}
        </button>
      </div>
      {entries.map((key) => {
        const address = [...path, key];
        return (
          <section
            className={"config-entry" + (field.kind === "mappings" ? " mapping" : "")}
            key={key}
            id={"entry-" + key}
          >
            <div className="entry-head">
              <code>{key}</code>
              <IconButton
                label={"Rename " + key}
                onClick={() => {
                  type(key);
                  open({ kind: "rename", name: key });
                }}
              >
                <Pencil size={14} />
              </IconButton>
              <IconButton label={"Delete " + key} onClick={() => open({ kind: "delete", name: key })}>
                <Trash2 size={15} />
              </IconButton>
            </div>
            {field.kind === "validators" ? (
              <Validator ws={ws} name={key} />
            ) : field.kind === "groups" ? (
              <ListEditor ws={ws} path={address} label={key + " permissions"} />
            ) : (
              <Choice
                ariaLabel={key + " screen"}
                value={config.get(address).toUpperCase()}
                options={screenTypes.map((value) => ({
                  value,
                  label: value[0] + value.slice(1).toLowerCase(),
                }))}
                onChange={(value) => edit({ kind: "set", path: address, value })}
              />
            )}
            {issuesByName.get(key)?.map((issue) => (
              <small key={issue.message} className="field-error">
                {issue.message}
              </small>
            ))}
          </section>
        );
      })}
      {action &&
        (action.kind === "delete" ? (
          <Confirm
            name={"Delete " + label + "?"}
            description={
              "Remove “" + action.name + "” from " + config.file + "? You can undo this change."
            }
            button="Delete"
            close={close}
            danger
            done={() => {
              edit({ kind: "remove", path: [...path, action.name] });
              close();
            }}
          />
        ) : (
          <Modal name={(action.kind === "create" ? "Add " : "Rename ") + label} close={close}>
            <form
              className="new-form"
              onSubmit={(event) => {
                event.preventDefault();
                add();
              }}
            >
              <TextField
                label={field.kind === "mappings" ? "Tag prefix" : "Name"}
                value={name}
                change={type}
                error={clean ? invalid : undefined}
                placeholder={
                  field.kind === "mappings" ? "who" : field.kind === "groups" ? "BUILD" : "World name"
                }
                autoFocus
              />
              <div className="modal-footer">
                <button type="button" className="secondary" onClick={close}>
                  Cancel
                </button>
                <button type="submit" className="primary" disabled={!clean || !!invalid}>
                  {action.kind === "create" ? "Add " + label : "Rename"}
                </button>
              </div>
            </form>
          </Modal>
        ))}
    </div>
  );
}
