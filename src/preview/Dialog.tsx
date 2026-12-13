import { usePreviewSession } from "./Session";
import { Mini, plain } from "./Text";
import { ItemStack } from "./Item";
import { GameControl } from "./GameControl";
import type { Answer } from "./Inventory";
import type { DialogInput, DialogButton, OfKind } from "../model";

const completions = ["spawn", "market", "arena", "home"];
function range(input: DialogInput) {
  const [min = 0, max = 100, step = 1, selected] = input.constraints?.map(Number) ?? [];
  if (![min, max, step].every(Number.isFinite) || step <= 0 || max <= min)
    return { min: 0, max: 100, step: 1, initial: 50 };
  const midpoint = min + Math.round((max - min) / (2 * step)) * step;
  const initial = Math.min(max, Math.max(min, Number.isFinite(selected) ? selected : midpoint));
  return { min, max, step, initial: Number(initial.toFixed(5)) };
}
function first(input: DialogInput) {
  if (input.input_type === "choice") return String(input.constraints?.[0] ?? "");
  if (input.input_type === "number") return String(range(input).initial);
  return "";
}
function Field({
  row,
  value,
  change,
}: {
  row: DialogInput;
  value: string;
  change: (value: string) => void;
}) {
  const label = plain(row.label);
  switch (row.input_type) {
    case "choice": {
      const options = row.constraints?.map(String) ?? [];
      return (
        <button
          type="button"
          className="mc-button"
          aria-label={label}
          onClick={() => change(options[(options.indexOf(value) + 1) % options.length] ?? "")}
        >
          <Mini text={row.label} />: <Mini text={value} />
        </button>
      );
    }
    case "number": {
      const { min, max, step } = range(row);
      return (
        <label className="mc-slider">
          <input
            aria-label={label}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => change(e.target.value)}
          />
          <span>
            <Mini text={row.label} />: {value}
          </span>
        </label>
      );
    }
    case "text": {
      const lines = Math.max(1, Math.min(16, row.max_lines ?? 1));
      const props = {
        value,
        maxLength: Math.max(1, Math.min(8192, row.max_length ?? 256)),
        spellCheck: false,
      };
      return (
        <label
          className="mc-input-label"
          style={{ width: Math.max(1, Math.min(1024, row.width ?? 200)) }}
        >
          <span>
            <Mini text={row.label} />
          </span>
          {lines > 1 ? (
            <textarea
              className="mc-textbox"
              style={{ height: lines * 9 + 8 }}
              {...props}
              onChange={(e) => change(e.target.value.split("\n").slice(0, lines).join("\n"))}
            />
          ) : (
            <input {...props} className="mc-textbox" onChange={(e) => change(e.target.value)} />
          )}
        </label>
      );
    }
  }
}
const no: DialogButton = { label: "<red>Cancel</red>" };
function GameButton({ button, run }: { button: DialogButton; run: () => void }) {
  return (
    <GameControl
      className="mc-button"
      tip={button.tooltip && <Mini text={button.tooltip} />}
      onClick={run}
    >
      <Mini text={button.label} />
    </GameControl>
  );
}
function DialogTitle({ text }: { text: string }) {
  return (
    <div className="mc-dialog-title">
      <span title={plain(text)}>
        <Mini text={text} />
      </span>
    </div>
  );
}
export function Dialog({ p, answer }: { p: OfKind<"dialog"> | OfKind<"confirmation">; answer: Answer }) {
  const { sample, edit } = usePreviewSession();
  if (p.type === "confirmation")
    return (
      <div className="mc-dialog">
        <DialogTitle text={p.title ?? "&8Confirm Action"} />
        <div className="mc-dialog-body">
          <Mini text={p.prompt_text} />
        </div>
        <div className="mc-footer">
          <GameButton
            button={{ label: p.confirm_text ?? "&aConfirm" }}
            run={() => answer(p.value_mode ? "true" : "Confirmed")}
          />
          <GameButton
            button={{ label: p.cancel_text ?? "&cCancel" }}
            run={() => answer(p.value_mode ? "false" : null)}
          />
        </div>
      </div>
    );
  const layout = p.dialog_type;
  const grid = layout.type === "multi_action";
  const fallback = grid && layout.actions_source && completions.length > (layout.max_buttons ?? 5);
  const actions: DialogButton[] = grid
    ? layout.actions_source
      ? completions.map((label) => ({ label }))
      : (layout.actions ?? [])
    : [];
  const rows: DialogInput[] = !grid
    ? (p.base?.inputs ?? [])
    : fallback
      ? [{ label: p.title, input_type: "text" }]
      : [];
  const value = (row: DialogInput, i: number) => sample.fields?.[i] ?? first(row);
  const submit = () => answer(rows.map(value));
  return (
    <div className="mc-dialog">
      <DialogTitle text={p.title} />
      <div className="mc-dialog-body">
        {fallback && (
          <div className="mc-notice">
            Too many options ({completions.length}), enter argument manually.
          </div>
        )}
        {p.base?.body?.map((v, i) =>
          v.type === "item" ? (
            <ItemStack
              key={i}
              name={v.material ?? "paper"}
              amount={v.amount}
              item_model={v.item_model}
            />
          ) : (
            <div key={i} style={{ width: v.width ?? 200, maxWidth: "100%" }}>
              <Mini text={v.content ?? ""} />
            </div>
          ),
        )}
        {rows.map((row, i) => (
          <Field
            key={i}
            row={row}
            value={value(row, i)}
            change={(next) => edit({ fields: { ...sample.fields, [i]: next } })}
          />
        ))}
        {grid && !fallback && (
          <div
            className="mc-actions"
            style={{
              gridTemplateColumns:
                "repeat(" +
                Math.max(1, Math.min(5, actions.length, layout.columns)) +
                ",minmax(0,200px))",
            }}
          >
            {actions.map((a, i) => (
              <GameButton key={i} button={a} run={() => answer(a.return ?? plain(a.label))} />
            ))}
          </div>
        )}
      </div>
      <div className="mc-footer">
        {(!grid || fallback) && (
          <GameButton button={grid ? { label: "<green>Confirm" } : layout.confirm_action} run={submit} />
        )}
        <GameButton
          button={grid ? (layout.exit_action ?? no) : (layout.cancel_action ?? no)}
          run={() => answer(null)}
        />
      </div>
    </div>
  );
}
