import { useContext, useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Ellipsis,
  Keyboard,
  Plus,
  Scale,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { isPrompt, reference } from "../model";
import { titleCase, types } from "../templates";
import type { Workspace } from "../workspace";
import { Item } from "../preview/Item";
import { LocalPreview } from "../preview/Session";
import type { Problem } from "../validation";
import { IconButton } from "./Controls";

type Actions = {
  ws: Workspace;
  index: number;
  remove: (index: number) => void;
  copy: (s: string, note?: string) => void;
  picked: () => void;
};
export function EntryMenu({ ws, index, remove, copy, picked }: Actions) {
  const local = useContext(LocalPreview);
  const p = ws.lib.entries[index];
  const group = ws.lib.entries.map((v, i) => ({ v, i })).filter(({ v }) => isPrompt(v) === isPrompt(p));
  const position = group.findIndex((v) => v.i === index);
  return (
    <Menu.Root>
      <Menu.Trigger type="button" aria-label={"Options for " + p.id} className="icon-button options">
        <Ellipsis size={17} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="popup menu" align="end" sideOffset={5} collisionPadding={10}>
          <Menu.Item
            className="menu-item"
            disabled={local === null}
            onSelect={() => copy(reference(p, local?.delimiters), "Preset tag copied")}
          >
            <Copy />
            Copy tag
          </Menu.Item>
          <Menu.Item
            className="menu-item"
            onSelect={() => {
              ws.duplicate(index);
              picked();
            }}
          >
            <Plus />
            Duplicate
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item
            className="menu-item"
            disabled={position === 0}
            onSelect={() => ws.reorder(index, group[position - 1].i)}
          >
            <ArrowUp />
            Move up
          </Menu.Item>
          <Menu.Item
            className="menu-item"
            disabled={position === group.length - 1}
            onSelect={() => ws.reorder(index, group[position + 1].i)}
          >
            <ArrowDown />
            Move down
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item className="menu-item danger" onSelect={() => remove(index)}>
            <Trash2 />
            Delete
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
type Props = Omit<Actions, "index"> & {
  search: RefObject<HTMLInputElement | null>;
  create: (actions: boolean) => void;
  problems: Problem[];
  shortcuts: () => void;
  query: string;
  changed?: Set<string>;
  filter: (q: string) => void;
  close?: () => void;
};
export function LibraryPanel({
  ws,
  create,
  remove,
  copy,
  problems,
  shortcuts,
  query,
  changed,
  filter,
  picked,
  search,
  close,
}: Props) {
  const [hidden, toggle] = useState<string[]>([]);
  const [target, over] = useState(-1);
  const drag = useRef<number | null>(null);
  const q = query.trim().toLowerCase();
  const entries = ws.lib.entries
    .map((p, i) => ({ p, i }))
    .filter(({ p }) =>
      [p.id, titleCase(p.id), types[p.type].label].some((s) => s.toLowerCase().includes(q)),
    );
  const selected = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [ws.index, ws.lib.entries.length, q]);
  return (
    <aside className="library">
      <div className="library-top">
        <div className="panel-title">
          <h2>Presets</h2>
          {close && (
            <IconButton label="Close presets" onClick={close}>
              <X size={17} />
            </IconButton>
          )}
          <button type="button" className="new-button" onClick={() => create(false)}>
            <Plus size={15} />
            New
          </button>
        </div>
        <label className="search field">
          <Search size={16} />
          <input
            ref={search}
            value={query}
            onChange={(e) => filter(e.target.value)}
            aria-label="Search presets"
            placeholder="Search presets…"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                filter("");
                e.currentTarget.blur();
              }
              if (e.key === "Enter" && entries[0]) {
                ws.select(entries[0].i);
                filter("");
                picked();
                e.currentTarget.blur();
              }
            }}
          />
          {query ? (
            <button type="button" onClick={() => filter("")} aria-label="Clear search">
              <X size={14} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </label>
      </div>
      <div className="library-scroll">
        {(["Prompts", "Actions"] as const).map((group) => {
          const list = entries.filter(({ p }) => isPrompt(p) === (group === "Prompts"));
          if (!list.length && q) return null;
          const open = q !== "" || !hidden.includes(group);
          return (
            <section className="library-section" key={group}>
              <div className="group-title">
                <button
                  type="button"
                  className="group-toggle"
                  aria-expanded={open}
                  onClick={() => toggle(open ? [...hidden, group] : hidden.filter((x) => x !== group))}
                >
                  <ChevronDown size={13} />
                  {group}
                  <span>{list.length}</span>
                </button>
                <IconButton
                  label={group === "Actions" ? "New action" : "New prompt"}
                  onClick={() => create(group === "Actions")}
                >
                  <Plus size={15} />
                </IconButton>
              </div>
              {open &&
                list.map(({ p, i }) => (
                  <div
                    key={ws.entryKeys[i]}
                    className={
                      "list-entry" +
                      (ws.index === i ? " chosen" : "") +
                      (target === i ? " dropping" : "")
                    }
                    onDragOver={(e) => {
                      if (
                        drag.current !== null &&
                        isPrompt(ws.lib.entries[drag.current]) === isPrompt(p)
                      ) {
                        e.preventDefault();
                        over(i);
                      }
                    }}
                    onDragLeave={() => over(-1)}
                    onDrop={(e) => {
                      if (drag.current !== null) {
                        e.preventDefault();
                        ws.reorder(drag.current, i);
                        drag.current = null;
                        over(-1);
                      }
                    }}
                  >
                    <button
                      className="list-main"
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        drag.current = i;
                        e.dataTransfer.setData("text/plain", p.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        drag.current = null;
                        over(-1);
                      }}
                      onClick={() => {
                        ws.select(i);
                        picked();
                      }}
                      aria-current={ws.index === i ? "true" : undefined}
                      ref={ws.index === i ? selected : undefined}
                      title={p.id}
                      aria-label={"Select " + p.id}
                    >
                      <span className="list-image">
                        <Item name={types[p.type].icon} size={24} />
                      </span>
                      <span className="list-copy">
                        <strong>{titleCase(p.id) || "Untitled"}</strong>
                        <small>{types[p.type].label}</small>
                      </span>
                      {problems.some((e) => e.index === i) ? (
                        <TriangleAlert size={14} className="warn" />
                      ) : changed?.has(p.id) ? (
                        <span className="draft-dot" title="Unpublished changes" />
                      ) : null}
                    </button>
                    <EntryMenu {...{ ws, index: i, remove, copy, picked }} />
                  </div>
                ))}
              {open && !list.length && (
                <button
                  type="button"
                  className="empty-group"
                  onClick={() => create(group === "Actions")}
                >
                  <Plus size={14} />
                  New {group === "Actions" ? "action" : "prompt"}
                </button>
              )}
            </section>
          );
        })}
        {!entries.length && q && (
          <div className="no-results">
            <Search size={22} />
            No matching presets<button onClick={() => filter("")}>Clear search</button>
          </div>
        )}
      </div>
      <LibraryFooter shortcuts={shortcuts} />
    </aside>
  );
}

export function LibraryFooter({ shortcuts }: { shortcuts: () => void }) {
  return (
    <div className="library-footer">
      <a href="https://cyr1en.gitbook.io/commandprompter/" target="_blank" rel="noopener noreferrer">
        <BookOpen />
        Documentation
        <ArrowUpRight />
      </a>
      <button type="button" onClick={shortcuts}>
        <Keyboard />
        Keyboard shortcuts<kbd>?</kbd>
      </button>
      <a href="/legal/" target="_blank" rel="noopener noreferrer">
        <Scale />
        Privacy &amp; terms
        <span className="sr-only"> (opens in a new tab)</span>
        <ArrowUpRight />
      </a>
    </div>
  );
}

export function CopyButton({ label, copy }: { label: string; copy: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      className={done ? "copied" : ""}
      label={done ? "Copied" : label}
      onClick={() => {
        copy();
        setDone(true);
        setTimeout(() => setDone(false), 1300);
      }}
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
    </IconButton>
  );
}
