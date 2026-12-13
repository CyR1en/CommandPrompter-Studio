import { useId, useState } from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { Choice, IconButton, Material, Switch, TextField } from "../components/Controls";
import { ModelField, PackPicker } from "../components/PackControls";
import { ModelIcon } from "../preview/Item";
import { filler } from "../preview/sample";
import { modelSettings } from "./previewData";
import { titleCase, materialKey } from "../templates";
import { Collection, ListEditor } from "./Collections";
import { languages, type Field, type Group, type Section } from "./fields";
import { checked, signs } from "./validation";
import type { ConfigWorkspace } from "./useConfig";

type InputProps = { ws: ConfigWorkspace; field: Field; label: string; group: Group };
const signOptions = signs.map((key) => ({ value: key, label: titleCase(key), icon: key }));

function Language({ value, change }: { value: string; change: (value: string) => void }) {
  const [free, setFree] = useState(false);
  const custom = !languages.some((language) => language.value === value);
  const [choose, setChoose] = useState(false);
  if (free || (custom && !choose))
    return (
      <div className="config-language">
        <TextField label="Custom locale" value={value} change={change} mono />
        <IconButton
          label="Choose language"
          onClick={() => {
            setChoose(true);
            setFree(false);
          }}
        >
          <ChevronDown size={16} />
        </IconButton>
      </div>
    );
  return (
    <Choice
      label="Language"
      value={value}
      options={[...languages, { value: "custom", label: "Custom locale…" }]}
      onChange={(next) => {
        setChoose(false);
        if (next === "custom") setFree(true);
        else change(next);
      }}
    />
  );
}

const fixedItems = new Map([
  ["PlayerUI.Empty-Item-Model", "gray_dye"],
  ["ConfirmationUI.GUI.Filler-Item.Item-Model", filler.name],
  ["ItemUI.Filler.Item-Model", filler.name],
  ["ItemUI.Empty.Item-Model", "gray_dye"],
  ["ItemUI.Previous.Item-Model", "arrow"],
  ["ItemUI.Next.Item-Model", "arrow"],
  ["ItemUI.Cancel.Item-Model", "barrier"],
]);

function groupItem(ws: ConfigWorkspace, group: Group, path = "") {
  const art = group.fields.find((field) => field.kind === "material");
  if (art) {
    const root = art.path.slice(0, art.path.lastIndexOf("."));
    return { name: ws.config.get(art.path), ...modelSettings(ws.config, root) };
  }
  if (path.startsWith("PlayerUI.Skull-"))
    return { name: "player_head", ...modelSettings(ws.config, "PlayerUI.Skull") };
  return {
    name: fixedItems.get(path) ?? group.icon ?? "paper",
    item_model: path && ws.config.get(path),
  };
}

function Input({ ws, field, label, group }: InputProps) {
  const id = useId();
  const { config, edit } = ws;
  const { path } = field;
  if (field.kind === "commands" || field.kind === "warnings")
    return <ListEditor ws={ws} label={field.label} path={path} warnings={field.kind === "warnings"} />;
  if (field.kind === "groups" || field.kind === "validators" || field.kind === "mappings")
    return <Collection ws={ws} field={field} />;
  const value = config.get(path);
  const set = (next: string | number | boolean) => edit({ kind: "set", path, value: next });
  switch (field.kind) {
    case "toggle":
      return (
        <Switch
          label={field.label}
          ariaLabel={label}
          on={checked(value)}
          change={set}
          description={field.hint}
        />
      );
    case "material":
      return <Material label={field.label} ariaLabel={label} value={value} change={set} />;
    case "model":
      return (
        <ModelField
          label={field.label}
          ariaLabel={label}
          item={groupItem(ws, group, path)}
          change={set}
        />
      );
    case "sign":
      return (
        <Choice
          label={field.label}
          value={materialKey(value)}
          options={signOptions}
          onChange={(key) => set(key.toUpperCase())}
        />
      );
    case "locale":
      return <Language value={value} change={set} />;
    case "choice":
      return (
        <Choice
          label={field.label}
          options={field.options}
          value={
            field.options.find((option) => option.value.toLowerCase() === value.toLowerCase())?.value ??
            value
          }
          onChange={(key) => set(field.numeric ? Number(key) : key)}
        />
      );
    case "number":
      return (
        <div className="control">
          <label className="field-name" htmlFor={id}>
            {field.label}
          </label>
          <span className="field">
            <input
              id={id}
              type="number"
              aria-label={label}
              value={value}
              min={field.min}
              max={field.max}
              step={field.decimal ? "any" : 1}
              aria-invalid={config.issues.some((issue) => issue.path === path)}
              onChange={(event) => set(event.target.value === "" ? "" : event.target.valueAsNumber)}
            />
            {field.unit && <span className="unit">{field.unit}</span>}
            {/Custom-?Model-?Data$/.test(path) && (
              <PackPicker
                item={groupItem(ws, group, path)}
                kind="data"
                change={(v) => set(v.custom_model_data)}
              />
            )}
          </span>
        </div>
      );
    default:
      return (
        <TextField
          label={field.label}
          ariaLabel={label}
          value={value}
          change={set}
          format={field.kind === "formatted"}
          mono={path.startsWith("Syntax.") || path === "Argument-Regex"}
          placeholder={field.kind === "formatted" ? "Use default" : undefined}
          multiline={path === "Prompt-Prefix" || value.includes("\n")}
        />
      );
  }
}

function Setting({ field, ws, group }: { ws: ConfigWorkspace; field: Field; group: Group }) {
  const { config, edit } = ws;
  const { path } = field;
  const toggle = field.kind === "toggle";
  const collection = field.kind === "groups" || field.kind === "validators" || field.kind === "mappings";
  const reset = config.custom.has(path) && !collection;
  const errors = config.issues.filter((issue) => issue.path === path && issue.name === undefined);
  const label =
    group.icon && field.label !== "Search title"
      ? group.title + " " + field.label.toLowerCase()
      : field.label;
  const muted =
    field.kind === "warnings" &&
    config.values(path).some((item) => Number(item) >= Number(config.get("Prompt-Timeout")));
  return (
    <div
      id={"config-" + path}
      tabIndex={-1}
      title={path}
      className={
        "config-setting" +
        (field.half ? " half" : "") +
        (toggle ? " boolean" : "") +
        (reset ? " custom" : "") +
        (errors.length ? " invalid" : "")
      }
    >
      <Input ws={ws} field={field} label={label} group={group} />
      {reset && (
        <IconButton
          label={"Reset " + label}
          className="reset-setting"
          onClick={() => edit({ kind: "reset", path, defaults: config.defaults })}
        >
          <RotateCcw size={13} />
        </IconButton>
      )}
      {errors.map((issue) => (
        <small key={issue.message} className="field-error">
          {issue.message}
        </small>
      ))}
      {!errors.length && !toggle && !collection && field.hint && (
        <small className="hint">{field.hint}</small>
      )}
      {muted && <small className="hint warn">Warnings at or above the timeout will be skipped.</small>}
    </div>
  );
}

export function ConfigForm({ section, ws }: { section: Section; ws: ConfigWorkspace }) {
  return (
    <div className="config-form" key={section.id}>
      {section.groups.map((group) => {
        return (
          <section className="config-card" key={group.title} aria-label={group.title}>
            <h2>
              {group.icon && <ModelIcon item={groupItem(ws, group)} size={22} />}
              {group.title}
            </h2>
            <div className="config-fields">
              {group.fields.map((field) => (
                <Setting key={field.path} {...{ field, group, ws }} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
