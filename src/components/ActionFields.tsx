import { type Action, type Preset, type Prompt } from "../model";
import { defaultAction } from "../templates";
import { Choice, NumberField, Switch, TextField } from "./Controls";

type SideEffect = Exclude<Preset, Prompt>;

function CommandFields({
  value: a,
  set,
  immediate = false,
}: {
  value: Action;
  set: (v: Action) => void;
  immediate?: boolean;
}) {
  return (
    <>
      <TextField
        label="Command"
        mono
        multiline
        value={a.command}
        change={(command) => set({ ...a, command })}
        hint="Use {player} for the initiator and {0} for the first answer."
      />
      <Choice
        label="Run as"
        value={a.execute_as}
        options={["player", "console"]}
        onChange={(v) => set({ ...a, execute_as: v === "player" ? "player" : "console" })}
      />
      {!immediate && (
        <NumberField
          label="Delay"
          unit="ticks"
          placeholder="0"
          min={0}
          max={72000}
          value={a.delay_ticks}
          change={(delay_ticks) => set({ ...a, delay_ticks })}
        />
      )}
      {a.execute_as === "console" && (
        <Switch
          label="Allow multiple arguments"
          description="Allow spaces and selectors in console-bound answers. Only enable for trusted input."
          on={a.allow_args ?? false}
          change={(allow_args) => set({ ...a, allow_args })}
        />
      )}
    </>
  );
}
export function ActionFields({ p, set }: { p: SideEffect; set: (v: SideEffect) => void }) {
  if (p.type === "approval_gate")
    return (
      <>
        <TextField
          mono
          label="Approver"
          value={p.target}
          change={(target) => set({ ...p, target })}
          hint="Player name or an answer reference, such as {0}."
        />
        <TextField
          multiline
          label="Request message"
          value={p.message}
          change={(message) => set({ ...p, message })}
        />
        <NumberField
          label="Timeout"
          unit="sec"
          min={1}
          max={3600}
          placeholder={30}
          value={p.timeout}
          change={(timeout) => set({ ...p, timeout })}
        />
        <Choice
          label="Self approval"
          value={p.self_approval_policy ?? "auto_approve"}
          options={["auto_approve", "require_confirm"]}
          onChange={(v) =>
            set({ ...p, self_approval_policy: v === "require_confirm" ? v : "auto_approve" })
          }
        />
        <hr />
        <Switch
          label="Run on denial"
          on={!!p.on_deny}
          change={(on) =>
            set({
              ...p,
              on_deny: on ? { ...defaultAction, command: "msg {player} Request denied." } : undefined,
            })
          }
        />
        {p.on_deny && (
          <CommandFields immediate value={p.on_deny} set={(on_deny) => set({ ...p, on_deny })} />
        )}
      </>
    );
  return (
    <>
      <Choice
        label="Run when"
        value={p.execution_policy}
        options={[
          { value: "on_complete", label: "Prompt completes" },
          { value: "on_cancel", label: "Prompt is cancelled" },
        ]}
        onChange={(v) =>
          set({ ...p, execution_policy: v === "on_cancel" ? "on_cancel" : "on_complete" })
        }
      />
      {p.type === "post_command" ? (
        <CommandFields value={p} set={(v) => set({ ...p, ...v })} />
      ) : (
        <>
          <TextField
            label="Condition"
            multiline
            mono
            value={p.condition}
            change={(condition) => set({ ...p, condition })}
            hint="Example: {0} >= 10"
          />
          {(["if_true", "if_false"] as const).map((key) => (
            <div key={key} className="stack">
              <hr />
              <Switch
                label={key === "if_true" ? "If true" : "If false"}
                on={!!p[key]}
                change={(on) => set({ ...p, [key]: on ? defaultAction : undefined })}
              />
              {p[key] && <CommandFields value={p[key]} set={(v) => set({ ...p, [key]: v })} />}
            </div>
          ))}
        </>
      )}
    </>
  );
}
