import { useContext, useState } from "react";
import { LocalPreview } from "../preview/Session";
import { Play, Plus, X } from "lucide-react";
import type { AnvilButton, OfKind, Prompt, NavButton } from "../model";
import { titleCase, materialKey, navigation } from "../templates";
import { ModelIcon } from "../preview/Item";
import { ModelField, PackPicker } from "./PackControls";
import { Choice, Fold, IconButton, Material, NumberField, Switch, TextField } from "./Controls";
import { DialogFields } from "./DialogFields";

function ControlItem({
  name,
  item,
  set,
  input = false,
}: {
  name: string;
  item: AnvilButton | NavButton;
  set: (b: AnvilButton | NavButton) => void;
  input?: boolean;
}) {
  const preview = { ...item, name: item.button_icon };
  const setData = (v: number | undefined) => set({ ...item, custom_model_data: v ?? 0 });
  return (
    <Fold
      title={name}
      description={!item.show && !input ? "Hidden" : titleCase(materialKey(item.button_icon))}
      icon={<ModelIcon item={preview} size={26} />}
    >
      {!input && <Switch label="Show item" on={item.show} change={(show) => set({ ...item, show })} />}
      {(input || item.show) && (
        <>
          <Material value={item.button_icon} change={(button_icon) => set({ ...item, button_icon })} />
          {!input && (
            <TextField
              label="Display name"
              format
              value={item.button_text}
              change={(button_text) => set({ ...item, button_text })}
            />
          )}
          <TextField
            label="Hover text"
            multiline
            format
            value={item.button_hover_text}
            change={(button_hover_text) => set({ ...item, button_hover_text })}
          />
          <div className="split">
            {"slot" in item ? (
              <NumberField
                label="Slot"
                min={0}
                max={8}
                value={item.slot}
                change={(slot) => set({ ...item, slot: slot ?? 0 })}
              />
            ) : (
              <NumberField
                label="Damage"
                value={item.damage}
                placeholder={0}
                change={(damage) => set({ ...item, damage })}
              />
            )}
            <NumberField
              label="Model data"
              value={item.custom_model_data}
              change={setData}
              suffix={
                <PackPicker
                  item={preview}
                  kind="data"
                  allItems
                  change={({ name, item_model, custom_model_data }) =>
                    set({ ...item, button_icon: name, item_model, custom_model_data })
                  }
                />
              }
            />
          </div>
          <ModelField item={preview} change={(v) => set({ ...item, item_model: v || undefined })} />
        </>
      )}
    </Fold>
  );
}

function SignFields({ p, set }: { p: OfKind<"sign">; set: (v: Prompt) => void }) {
  const lines = p.default_lines ?? [];
  return (
    <>
      <Switch
        label="Custom sign lines"
        on={lines.length > 0}
        change={(on) =>
          set({ ...p, default_lines: on ? [...p.prompt_text.split("{br}").slice(0, 3), ""] : undefined })
        }
        description="When set, these four lines replace the prompt text on the sign."
      />
      {lines.length > 0 &&
        Array.from({ length: 4 }, (_, i) => (
          <TextField
            key={i}
            label={"Line " + (i + 1)}
            value={lines[i]}
            placeholder="Empty"
            format
            change={(v) =>
              set({
                ...p,
                default_lines: Array.from({ length: 4 }, (_, j) => (i === j ? v : (lines[j] ?? ""))),
              })
            }
          />
        ))}
    </>
  );
}
function ItemFields({ p, set }: { p: OfKind<"item">; set: (v: Prompt) => void }) {
  const source = p.source?.toLowerCase() ?? "inventory";
  const normalized = source === "inv" ? "inventory" : source === "mainhand" ? "hand" : source;
  return (
    <>
      <Choice
        label="Item source"
        value={normalized}
        options={["inventory", "hand", "armor", "catalog"]}
        onChange={(v) =>
          set({
            ...p,
            source: v,
            category: v === "catalog" ? "all" : undefined,
            output: v === "catalog" && p.output === "slot" ? "key" : p.output,
          })
        }
      />
      {source === "catalog" && (
        <TextField
          label="Category"
          mono
          value={p.category}
          placeholder="all"
          change={(v) => set({ ...p, category: v || undefined })}
          hint="Sample groups include all, food, tools, combat and building_blocks."
        />
      )}
      <Choice
        label="Answer format"
        value={p.output?.toLowerCase() ?? "key"}
        options={[
          { label: "Item key · minecraft:stone", value: "key" },
          { label: "Material · STONE", value: "material" },
          { label: "Stack size", value: "amount" },
          ...(source !== "catalog" ? [{ label: "Inventory slot", value: "slot" }] : []),
        ]}
        onChange={(output) => set({ ...p, output })}
      />
      <TextField
        label="Sound on open"
        mono
        value={p.sound}
        placeholder="Optional"
        change={(v) => set({ ...p, sound: v || undefined })}
      />
    </>
  );
}
export function DisplayFields({ p, set }: { p: Prompt; set: (v: Prompt) => void }) {
  return (
    <>
      {p.type !== "dialog" && (
        <>
          {p.type === "anvil" && (
            <TextField
              label="Window title"
              value={p.title}
              format
              change={(title) => set({ ...p, title })}
            />
          )}
          <TextField
            label={
              p.type === "anvil"
                ? "Initial text"
                : p.type === "item" || p.type === "player_ui"
                  ? "Window title"
                  : "Prompt text"
            }
            value={p.prompt_text}
            format
            multiline={p.type === "chat" || p.type === "confirmation"}
            change={(prompt_text) =>
              set(
                p.type === "anvil" && p.left_button.button_text === p.prompt_text
                  ? { ...p, prompt_text, left_button: { ...p.left_button, button_text: prompt_text } }
                  : { ...p, prompt_text },
              )
            }
          />
        </>
      )}
      {p.type === "anvil" && (
        <>
          <hr />
          <div className="section-label">Anvil items</div>
          <div className="stack close">
            <ControlItem
              name="Input item"
              item={p.left_button}
              input
              set={(left_button) => set({ ...p, left_button })}
            />
            <ControlItem
              name="Cancel item"
              item={p.right_button}
              set={(right_button) => set({ ...p, right_button })}
            />
          </div>
          <small className="hint">The result item comes from your server’s anvil settings.</small>
        </>
      )}
      {p.type === "chat" && (
        <>
          <hr />
          <Switch
            label="Show cancel option"
            on={p.cancel.send}
            change={(send) => set({ ...p, cancel: { ...p.cancel, send } })}
          />
          {p.cancel.send && (
            <>
              <TextField
                label="Cancel message"
                value={p.cancel.message}
                format
                change={(message) => set({ ...p, cancel: { ...p.cancel, message } })}
              />
              <Switch
                label="Clickable"
                on={p.cancel.clickable}
                change={(clickable) => set({ ...p, cancel: { ...p.cancel, clickable } })}
              />
              {p.cancel.clickable && (
                <TextField
                  label="Hover text"
                  value={p.cancel.hover_message}
                  format
                  change={(hover_message) => set({ ...p, cancel: { ...p.cancel, hover_message } })}
                />
              )}
            </>
          )}
        </>
      )}
      {p.type === "sign" && <SignFields p={p} set={set} />}
      {p.type === "item" && <ItemFields p={p} set={set} />}
      {p.type === "dialog" && <DialogFields p={p} patch={(patch) => set({ ...p, ...patch })} />}
      {p.type === "player_ui" && (
        <>
          <TextField
            label="Player filter"
            value={p.filter}
            mono
            placeholder="All online players"
            hint="The preview uses sample players."
            change={(v) => set({ ...p, filter: v || undefined })}
          />
          <hr />
          <div className="section-label">Navigation</div>
          {(["previous_button", "cancel_button", "next_button"] as const).map((k) => (
            <ControlItem
              name={titleCase(k)}
              item={p[k] ?? navigation[k]}
              key={k}
              set={(item) => {
                if ("slot" in item) set({ ...p, [k]: item });
              }}
            />
          ))}
        </>
      )}
      {p.type === "confirmation" && (
        <>
          <Choice
            label="Display mode"
            value={p.mode?.toLowerCase() ?? "gui"}
            options={[{ value: "gui", label: "Inventory" }, "dialog", "chat"]}
            onChange={(mode) => set({ ...p, mode })}
          />
          {p.mode?.toLowerCase() !== "chat" && (
            <TextField
              label="Window title"
              format
              value={p.title}
              placeholder="Confirm Action"
              change={(v) => set({ ...p, title: v || undefined })}
            />
          )}
          <TextField
            label="Confirm text"
            format
            value={p.confirm_text}
            placeholder="Confirm"
            change={(v) => set({ ...p, confirm_text: v || undefined })}
          />
          <TextField
            label="Cancel text"
            format
            value={p.cancel_text}
            placeholder="Cancel"
            change={(v) => set({ ...p, cancel_text: v || undefined })}
          />
          <TextField
            label="Sound on open"
            mono
            value={p.sound}
            placeholder="Optional"
            change={(v) => set({ ...p, sound: v || undefined })}
          />
          <Switch
            label="Return a value"
            description="Return true or false, including on decline."
            on={p.value_mode ?? false}
            change={(value_mode) => set({ ...p, value_mode })}
          />
        </>
      )}
    </>
  );
}

function Flags({
  flags,
  set,
}: {
  flags: Record<string, string>;
  set: (f: Record<string, string>) => void;
}) {
  const [key, name] = useState("");
  const [val, value] = useState("");
  const valid = key.trim() !== "__proto__" && key.trim() !== "" && !Object.hasOwn(flags, key.trim());
  return (
    <Fold title="Custom flags" description={Object.keys(flags).length + " configured"}>
      {Object.entries(flags).map(([k, v]) => (
        <div className="flag" key={k}>
          <TextField label={k} mono value={v} change={(s) => set({ ...flags, [k]: s })} />
          <IconButton
            label={"Remove " + k}
            onClick={() => {
              const next = { ...flags };
              delete next[k];
              set(next);
            }}
          >
            <X size={16} />
          </IconButton>
        </div>
      ))}
      <div className="split">
        <TextField label="Flag" value={key} change={name} placeholder="Key" />
        <TextField label="Value" value={val} change={value} />
      </div>
      <button
        className="secondary"
        type="button"
        disabled={!valid}
        onClick={() => {
          set({ ...flags, [key.trim()]: val });
          name("");
          value("");
        }}
      >
        <Plus size={14} />
        Add flag
      </button>
    </Fold>
  );
}

export function BehaviorFields({
  p,
  set,
  play,
}: {
  p: Prompt;
  set: (v: Prompt) => void;
  play: () => void;
}) {
  const b = p.behavior ?? {};
  const validators = useContext(LocalPreview)?.validators;
  function patch(values: Partial<typeof b>) {
    const behavior = { ...b, ...values };
    set({
      ...p,
      behavior: Object.values(behavior).every((v) => v === undefined) ? undefined : behavior,
    });
  }
  const t = p.title_display;
  return (
    <>
      <Switch
        label="Sanitize input"
        description="Strip formatting and special characters from submitted answers."
        on={p.sanitize ?? true}
        change={(sanitize) => set({ ...p, sanitize })}
      />
      <Switch
        label="Sensitive answers"
        description="Hide completed command feedback for this entire command."
        on={b.sensitive ?? false}
        change={(sensitive) => patch({ sensitive: sensitive || undefined })}
      />
      <NumberField
        label="Timeout"
        unit="sec"
        min={1}
        max={3600}
        value={b.timeout ?? ("timeout" in p ? p.timeout : undefined)}
        placeholder="Server default"
        change={(v) => {
          if (
            (p.type === "item" || p.type === "confirmation") &&
            p.timeout !== undefined &&
            b.timeout === undefined
          )
            set({ ...p, timeout: v });
          else patch({ timeout: v });
        }}
      />
      <Choice
        label="Answer type"
        value={b.answer_type ?? "NONE"}
        options={[
          { value: "NONE", label: "Any" },
          { value: "STRING", label: "Non-empty text" },
          { value: "INTEGER", label: "Integer" },
        ]}
        onChange={(v) => patch({ answer_type: v === "STRING" || v === "INTEGER" ? v : "NONE" })}
      />
      <TextField
        label="Validator alias"
        suggestions={validators}
        mono
        value={b.validator}
        placeholder="Optional"
        change={(v) => patch({ validator: v || undefined })}
        hint={
          validators?.length
            ? "Suggestions come from your local prompt-config.yml."
            : "Uses a validator from your server configuration."
        }
      />
      <TextField
        label="Break condition"
        mono
        value={b.break_if}
        placeholder={'{0} == "stop"'}
        change={(v) => patch({ break_if: v || undefined })}
        hint="Cancel when the condition is true."
      />
      <hr />
      <Switch
        label="Intro title"
        description="Show a title before the prompt opens."
        on={!!t}
        change={(on) =>
          set({
            ...p,
            title_display: on
              ? { main: p.type === "dialog" ? p.title : p.prompt_text, ticks: 70 }
              : undefined,
          })
        }
      />
      {t && (
        <>
          <TextField
            label="Main title"
            value={t.main}
            format
            change={(main) => set({ ...p, title_display: { ...t, main } })}
          />
          <TextField
            label="Subtitle"
            value={t.sub}
            format
            change={(sub) => set({ ...p, title_display: { ...t, sub } })}
          />
          <NumberField
            label="Duration"
            min={1}
            unit="ticks"
            value={t.ticks}
            placeholder={70}
            change={(ticks) => set({ ...p, title_display: { ...t, ticks } })}
          />
          <button type="button" className="secondary" onClick={play}>
            <Play size={15} />
            Preview title
          </button>
        </>
      )}
      <Flags
        flags={b.flags ?? {}}
        set={(v) => patch({ flags: Object.keys(v).length ? v : undefined })}
      />
    </>
  );
}
