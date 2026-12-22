import type { OfKind } from "../model";
import type { Answer } from "./Inventory";
import { hotbar } from "./sample";
import { ItemStack } from "./Item";
import { Mini, plain } from "./Text";
import { GameControl } from "./GameControl";
import { usePreviewSession } from "./Session";

const meterIcons = Array.from({ length: 10 }, (_, i) => <span key={i} />);

function Hud({ empty }: { empty: boolean }) {
  return (
    <div aria-hidden="true" className="mc-hud">
      <div className="mc-hearts">{meterIcons}</div>
      <div className="mc-level">24</div>
      <div className="mc-food">{meterIcons}</div>
      <div className="mc-xp">
        <span />
      </div>
      <div className="mc-hotbar">
        {!empty && hotbar.map((v, i) => <ItemStack key={i} name={v.name} amount={v.amount} />)}
      </div>
    </div>
  );
}

export function Chat({
  p,
  answer,
  empty,
}: {
  p: OfKind<"chat"> | OfKind<"confirmation"> | OfKind<"approval_gate">;
  answer: Answer;
  empty: boolean;
}) {
  const { sample, edit, defaults } = usePreviewSession();
  const message = sample.message ?? "";
  const text =
    p.type === "approval_gate"
      ? p.message.replaceAll("{player}", "Steve").replaceAll("{0}", "Alex")
      : p.prompt_text;
  return (
    <div className="mc-chat">
      <div className="mc-crosshair" />
      <div className="mc-chat-log">
        {p.type === "chat" ? (
          <>
            <Mini text={defaults.prefix ?? "<gradient:gold:yellow>[Prompter]</gradient> "} />
            <Mini text={text} />
            {p.cancel.send &&
              (p.cancel.clickable ? (
                <GameControl
                  tip={p.cancel.hover_message && <Mini text={p.cancel.hover_message} />}
                  onClick={() => answer(null)}
                >
                  <Mini text={p.cancel.message} />
                </GameControl>
              ) : (
                <Mini text={p.cancel.message} />
              ))}
          </>
        ) : p.type === "confirmation" ? (
          <>
            <Mini text={text} />{" "}
            <button type="button" onClick={() => answer(p.value_mode ? "true" : "Confirmed")}>
              <Mini text={p.confirm_text ?? "&aConfirm"} />
            </button>{" "}
            <button type="button" onClick={() => answer(p.value_mode ? "false" : null)}>
              <Mini text={p.cancel_text ?? "&cCancel"} />
            </button>
          </>
        ) : (
          <>
            {text}{" "}
            <button type="button" onClick={() => answer("Approved")}>
              <Mini text="&a&l[Approve]" />
            </button>{" "}
            <button type="button" onClick={() => answer("Denied")}>
              <Mini text="&c&l[Deny]" />
            </button>
            <div style={{ color: "#aaa" }}>
              You can also type /commandprompter approve or /commandprompter deny.
            </div>
          </>
        )}
      </div>
      <Hud empty={empty} />
      {p.type === "chat" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (message) answer(message);
          }}
        >
          <input
            spellCheck={false}
            aria-label="Sample chat answer"
            maxLength={Math.min(1024, Math.max(256, defaults.maxAnswerLength ?? 256))}
            value={message}
            onChange={(e) => edit({ message: e.target.value })}
          />
        </form>
      )}
    </div>
  );
}

export function Sign({ p, answer }: { p: OfKind<"sign">; answer: Answer }) {
  const { sample, edit, defaults } = usePreviewSession();
  const { position = "bottom", wood = "oak" } = defaults.sign ?? {};
  const lines = p.default_lines?.length ? p.default_lines : p.prompt_text.split("{br}").slice(0, 3);
  const start = p.default_lines?.length
    ? 0
    : position === "top"
      ? 1
      : position === "top-aggregate"
        ? 4 - lines.length
        : 0;
  const original = Array.from({ length: 4 }, (_, i) => plain(lines[i - start] ?? ""));
  const values = sample.lines ?? original;
  function done() {
    const parts = values
      .map((v, i) => (v.trim() === original[i].trim() ? "" : v.trim()))
      .filter(Boolean);
    if (p.default_lines?.length) answer(parts.join(" "));
    else if (position === "top-aggregate") answer(values.slice(0, start).join(" ").trim());
    else if (position === "bottom-aggregate") answer(values.slice(lines.length).join(" ").trim());
    else answer(values[position === "top" ? 0 : 3].trim());
  }
  return (
    <div className="mc-sign">
      <div>Edit Sign Message</div>
      <div
        className="mc-sign-board"
        style={{ backgroundImage: "url(/minecraft/sign-" + wood + ".png)" }}
      >
        {values.map((v, i) => (
          <input
            key={i}
            aria-label={"Sample sign line " + (i + 1)}
            value={v}
            maxLength={45}
            spellCheck={false}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                const next = event.currentTarget.nextElementSibling;
                if (next instanceof HTMLInputElement) next.focus();
                else done();
              }
            }}
            onChange={(event) => edit({ lines: values.with(i, event.target.value) })}
          />
        ))}
      </div>
      <button type="button" className="mc-button" onClick={done}>
        Done
      </button>
    </div>
  );
}
