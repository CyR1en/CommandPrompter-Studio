import { useState } from "react";
import { SlidersHorizontal, TriangleAlert } from "lucide-react";
import { isPrompt, type Kind } from "../model";
import { types, kinds } from "../templates";
import type { Workspace } from "../workspace";
import { Choice, TextField } from "./Controls";
import { BehaviorFields, DisplayFields } from "./PromptFields";
import { ActionFields } from "./ActionFields";
import { checkId, type Problem } from "../validation";
import { EntryMenu } from "./Library";

type Props = {
  ws: Workspace;
  problems: Problem[];
  play: () => void;
  convert: (k: Kind) => void;
  copy: (s: string, note?: string) => void;
  remove: (idx: number) => void;
  picked: () => void;
};
export function Inspector({ ws, problems, play, convert, copy, remove, picked }: Props) {
  const [tab, setTab] = useState("General");
  const p = ws.active;
  if (!p) return <aside className="inspector" />;
  const idError = checkId(
    p.id,
    p.type,
    ws.lib.entries.filter((_, i) => i !== ws.index),
  );
  return (
    <aside className="inspector">
      <div className="panel-title">
        <SlidersHorizontal size={17} />
        <h2>Properties</h2>
        <EntryMenu {...{ ws, index: ws.index, copy, remove, picked }} />
      </div>
      {isPrompt(p) && (
        <div className="tabs">
          {["General", "Behavior"].map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="inspector-scroll" key={tab}>
        <div className="stack">
          {tab === "General" || !isPrompt(p) ? (
            <>
              <TextField
                label="Preset ID"
                mono
                value={p.id}
                error={idError}
                change={(id) => ws.edit({ ...p, id })}
              />
              {isPrompt(p) ? (
                <>
                  <Choice
                    label="Prompt type"
                    options={kinds.map((k) => ({
                      value: k,
                      label: types[k].label,
                      icon: types[k].icon,
                    }))}
                    value={p.type}
                    onChange={(value) => {
                      const kind = kinds.find((k) => k === value);
                      if (kind && kind !== p.type) convert(kind);
                    }}
                  />
                  <hr />
                  <DisplayFields p={p} set={ws.edit} />
                </>
              ) : (
                <ActionFields p={p} set={ws.edit} />
              )}
            </>
          ) : (
            <BehaviorFields p={p} set={ws.edit} play={play} />
          )}
          {problems
            .filter((e) => e.index === ws.index && e.message !== idError)
            .map((e, i) => (
              <span className="inline-error" key={i}>
                <TriangleAlert size={15} />
                {e.message}
              </span>
            ))}
        </div>
      </div>
    </aside>
  );
}
