import { useContext, useState, type ReactNode } from "react";
import { LocalPreview } from "../preview/Session";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, Trash2 } from "lucide-react";
import { type DialogInput, type DialogBody, type DialogButton, type OfKind } from "../model";
import { Choice, TextField, Switch, Material, NumberField, IconButton } from "./Controls";
import { ModelField } from "./PackControls";
import { plain } from "../preview/Text";
import { titleCase } from "../templates";

function Rows<T>({
  items,
  label,
  change,
  add,
  summary,
  render,
}: {
  items: T[];
  label: string;
  change: (next: T[]) => void;
  add: () => T;
  summary: (r: T) => string;
  render: (r: T, update: (next: T) => void) => ReactNode;
}) {
  const [active, setActive] = useState(-1);
  const [dragged, drag] = useState(-1);
  function move(i: number, to: number) {
    if (i === to || i < 0 || to < 0 || to >= items.length) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(i, 1));
    change(next);
    setActive(to);
  }
  return (
    <div className="builder">
      {items.map((row, i) => (
        <div
          key={i}
          className="builder-row"
          onDragOver={(e) => {
            if (dragged >= 0) e.preventDefault();
          }}
          onDrop={() => {
            move(dragged, i);
            drag(-1);
          }}
        >
          <div className="row-header">
            <span
              className="gripper"
              draggable
              onDragStart={(e) => {
                drag(i);
                e.dataTransfer.setData("text/plain", String(i));
              }}
              onDragEnd={() => drag(-1)}
            >
              <GripVertical size={14} />
            </span>
            <button
              className="row-title"
              type="button"
              title={summary(row)}
              aria-expanded={active === i}
              onClick={() => setActive(active === i ? -1 : i)}
            >
              {summary(row) || "Untitled " + label}
            </button>
            {active === i && (
              <>
                <IconButton label="Move up" disabled={!i} onClick={() => move(i, i - 1)}>
                  <ArrowUp size={13} />
                </IconButton>
                <IconButton
                  label="Move down"
                  disabled={i === items.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown size={13} />
                </IconButton>
                <IconButton
                  label={"Remove " + label}
                  onClick={() => {
                    change(items.filter((_, j) => j !== i));
                    setActive(-1);
                  }}
                >
                  <Trash2 size={13} />
                </IconButton>
              </>
            )}
            <IconButton
              label={active === i ? "Collapse" : "Edit " + label + " " + (i + 1)}
              onClick={() => setActive(active === i ? -1 : i)}
            >
              <ChevronDown size={14} />
            </IconButton>
          </div>
          {active === i && (
            <div className="stack row-fields">
              {render(row, (next) => change(items.map((r, j) => (j === i ? next : r))))}
            </div>
          )}
        </div>
      ))}
      <button
        type="button"
        className="secondary full"
        onClick={() => {
          change([...items, add()]);
          setActive(items.length);
        }}
      >
        <Plus size={15} />
        Add {label}
      </button>
    </div>
  );
}
function BodyFields({ part, set }: { part: DialogBody; set: (p: DialogBody) => void }) {
  return (
    <>
      <Choice
        label="Content type"
        value={part.type}
        options={["plain_message", "item"]}
        onChange={(v) =>
          set(
            v === "item"
              ? { type: "item", material: "DIAMOND", amount: 1 }
              : { type: "plain_message", content: "Message" },
          )
        }
      />
      {part.type === "plain_message" ? (
        <>
          <TextField
            label="Message"
            multiline
            format
            value={part.content}
            change={(content) => set({ ...part, content })}
          />
          <NumberField
            label="Wrap width"
            min={1}
            max={1024}
            unit="px"
            placeholder="Auto"
            value={part.width}
            change={(width) => set({ ...part, width })}
          />
        </>
      ) : (
        <>
          <Material value={part.material ?? "PAPER"} change={(material) => set({ ...part, material })} />
          <NumberField
            label="Amount"
            min={1}
            value={part.amount}
            placeholder={1}
            change={(amount) => set({ ...part, amount })}
          />
          <ModelField
            item={{ name: part.material ?? "paper", item_model: part.item_model }}
            change={(v) => set({ ...part, item_model: v || undefined })}
          />
        </>
      )}
    </>
  );
}

function InputFields({ row, set }: { row: DialogInput; set: (p: DialogInput) => void }) {
  const validators = useContext(LocalPreview)?.validators;
  const choices = row.constraints ?? [];
  const numbers = [0, 100, 1].map((v, i) => Number(choices[i] ?? v));
  numbers.push(Number(choices[3] ?? Math.round((numbers[0] + numbers[1]) / 2)));
  return (
    <>
      <TextField label="Label" value={row.label} format change={(label) => set({ ...row, label })} />
      <Choice
        label="Input type"
        value={row.input_type}
        options={["text", "choice", "number"]}
        onChange={(v) => {
          const { label, validator } = row;
          if (v === "number") set({ label, validator, input_type: v, constraints: [0, 100, 1, 50] });
          else if (v === "choice") set({ label, validator, input_type: v, constraints: ["Yes", "No"] });
          else set({ label, validator, input_type: "text" });
        }}
      />
      <TextField
        label="Field validator"
        suggestions={validators}
        mono
        value={row.validator}
        placeholder="Optional alias"
        change={(v) => set({ ...row, validator: v || undefined })}
      />
      {row.input_type === "text" && (
        <>
          <NumberField
            label="Max length"
            min={1}
            max={8192}
            value={row.max_length}
            placeholder={256}
            change={(max_length) => set({ ...row, max_length })}
          />
          <div className="split">
            <NumberField
              label="Lines"
              min={1}
              max={16}
              value={row.max_lines}
              placeholder={1}
              change={(max_lines) => set({ ...row, max_lines })}
            />
            <NumberField
              label="Width"
              min={1}
              max={1024}
              unit="px"
              value={row.width}
              placeholder={200}
              change={(width) => set({ ...row, width })}
            />
          </div>
        </>
      )}
      {row.input_type === "choice" && (
        <TextField
          label="Choices"
          hint="One option per line"
          multiline
          value={choices.join("\n")}
          change={(v) => set({ ...row, constraints: v.split("\n") })}
        />
      )}
      {row.input_type === "number" && (
        <div className="split">
          {["Minimum", "Maximum", "Step", "Initial"].map((label, i) => (
            <NumberField
              decimal
              key={label}
              label={label}
              value={numbers[i]}
              min={i === 2 ? 0 : -2147483648}
              change={(v) =>
                set({ ...row, constraints: numbers.map((n, j) => (j === i ? (v ?? 0) : n)) })
              }
            />
          ))}
        </div>
      )}
    </>
  );
}
function ButtonFields({
  button,
  set,
  name,
  answer,
}: {
  button: DialogButton;
  set: (b: DialogButton) => void;
  name: string;
  answer?: boolean;
}) {
  return (
    <>
      <TextField
        label={name + " label"}
        value={button.label}
        format
        change={(label) => set({ ...button, label })}
      />
      <TextField
        label={name + " tooltip"}
        value={button.tooltip}
        format
        placeholder="Optional"
        change={(v) => set({ ...button, tooltip: v || undefined })}
      />
      {answer && (
        <TextField
          label="Return value"
          mono
          placeholder="Use the label"
          value={button.return}
          change={(v) => set({ ...button, return: v || undefined })}
        />
      )}
    </>
  );
}
type DialogPreset = OfKind<"dialog">;
type LayoutDraft = {
  id: string;
  layout: DialogPreset["dialog_type"];
  inputs?: DialogInput[];
};
export function DialogFields({
  p,
  patch,
}: {
  p: DialogPreset;
  patch: (v: Partial<DialogPreset>) => void;
}) {
  const d = p.dialog_type;
  const multi = d.type === "multi_action";
  const [draft, saveDraft] = useState<LayoutDraft>();
  const [manual, saveManual] = useState<{ id: string; actions: DialogButton[] }>();
  const other = draft?.id === p.id && draft.layout.type !== d.type ? draft : undefined;
  function changeLayout(type: string) {
    if (type === d.type) return;
    // Keep the alternate form in this panel while editing. Paper warns when a
    // multi-action layout exports input rows, even though it ignores them.
    const inputs = multi ? (p.base?.inputs ?? other?.inputs) : undefined;
    const dialog_type: DialogPreset["dialog_type"] =
      other?.layout ??
      (multi
        ? {
            type: "confirmation",
            confirm_action: { label: "Confirm" },
            cancel_action: d.exit_action ?? { label: "Cancel" },
          }
        : {
            type: "multi_action",
            columns: 2,
            actions: [{ label: "First" }, { label: "Second" }],
            exit_action: d.cancel_action,
          });
    saveDraft({ id: p.id, layout: d, inputs: p.base?.inputs });
    patch({ dialog_type, base: p.base?.body || inputs ? { body: p.base?.body, inputs } : undefined });
  }
  return (
    <>
      <TextField label="Dialog title" format value={p.title} change={(title) => patch({ title })} />
      <Choice
        label="Layout"
        options={[
          { label: "Form with confirmation", value: "confirmation" },
          { label: "Action buttons", value: "multi_action" },
        ]}
        value={d.type}
        onChange={changeLayout}
      />
      {other && (
        <small className="hint">
          Only the active layout is saved. Switch back while this panel is open to restore the other
          layout.
        </small>
      )}
      <hr />
      <div className="section-label">Body</div>
      <Rows
        items={p.base?.body ?? []}
        change={(body) => patch({ base: { ...p.base, body } })}
        label="content"
        add={() => ({ type: "plain_message", content: "Message" }) satisfies DialogBody}
        summary={(part) =>
          part.type === "item" ? titleCase(part.material ?? "Item") : plain(part.content ?? "")
        }
        render={(part, set) => <BodyFields part={part} set={set} />}
      />
      {!multi ? (
        <>
          <div className="section-label">Inputs</div>
          <Rows
            items={p.base?.inputs ?? []}
            change={(inputs) => patch({ base: { ...p.base, inputs } })}
            label="input"
            add={() => ({ label: "Your answer", input_type: "text" }) satisfies DialogInput}
            summary={(row) => plain(row.label) + " · " + titleCase(row.input_type)}
            render={(row, set) => <InputFields row={row} set={set} />}
          />
          <hr />
          <div className="section-label">Buttons</div>
          <ButtonFields
            name="Confirm"
            button={d.confirm_action}
            set={(confirm_action) => patch({ dialog_type: { ...d, confirm_action } })}
          />
          <ButtonFields
            name="Cancel"
            button={d.cancel_action ?? { label: "<red>Cancel</red>" }}
            set={(cancel_action) => patch({ dialog_type: { ...d, cancel_action } })}
          />
        </>
      ) : (
        <>
          {!!p.base?.inputs?.length && (
            <>
              <small className="hint">
                CommandPrompter ignores the imported inputs in this layout. Switch to a form to use them.
              </small>
              <button
                type="button"
                className="secondary"
                onClick={() => patch({ base: { ...p.base, inputs: undefined } })}
              >
                Remove unused inputs
              </button>
            </>
          )}
          <hr />
          <div className="section-label">Actions</div>
          <NumberField
            label="Columns"
            min={1}
            value={d.columns}
            change={(v) => patch({ dialog_type: { ...d, columns: v ?? 1 } })}
          />
          <Switch
            label="Use tab completion"
            description="Use command suggestions from the server."
            on={!!d.actions_source}
            change={(on) => {
              if (on && d.actions) saveManual({ id: p.id, actions: d.actions });
              patch({
                dialog_type: {
                  ...d,
                  actions_source: on ? "tab_completion" : undefined,
                  actions: on ? undefined : manual?.id === p.id ? manual.actions : [{ label: "First" }],
                },
              });
            }}
          />
          {d.actions_source ? (
            <NumberField
              label="Max buttons"
              placeholder={5}
              min={1}
              value={d.max_buttons}
              change={(max_buttons) => patch({ dialog_type: { ...d, max_buttons } })}
            />
          ) : (
            <Rows
              items={d.actions ?? []}
              change={(actions) => patch({ dialog_type: { ...d, actions } })}
              label="action"
              add={() => ({ label: "New action" })}
              summary={(b) => plain(b.label)}
              render={(b, set) => <ButtonFields button={b} set={set} name="Action" answer />}
            />
          )}
          <ButtonFields
            name="Exit"
            button={d.exit_action ?? { label: "<red>Cancel</red>" }}
            set={(exit_action) => patch({ dialog_type: { ...d, exit_action } })}
          />
        </>
      )}
    </>
  );
}
