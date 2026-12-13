import { type RefObject, useLayoutEffect, useRef } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Braces,
  Check,
  ChevronRight,
  FileCheck2,
  FileCog,
  Keyboard,
  ListChecks,
  Route,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Terminal,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { IconButton } from "../components/Controls";
import { Item } from "../preview/Item";
import { fieldsFor, filenames, sections, type Field, type Section } from "./fields";
import { names } from "./document";
import type { ConfigFiles, ConfigWorkspace } from "./useConfig";

type Navigate = (section: Section, path?: string, name?: string) => void;
type Props = {
  section: Section;
  files: ConfigFiles;
  go: Navigate;
  search: RefObject<HTMLInputElement | null>;
  query: string;
  filter: (next: string) => void;
  close?: () => void;
  shortcuts: () => void;
};
const icons = new Map<string, LucideIcon>([
  ["settings", Settings2],
  ["terminal", Terminal],
  ["syntax", Braces],
  ["shield", ShieldCheck],
  ["server", Server],
  ["checks", ListChecks],
  ["map", Route],
]);
const normalize = (s: string) => s.toLowerCase().replace(/[\s._-]+/g, "");

type Match = { field: Field; section: Section; name?: string };
function searchSettings(query: string, files: ConfigFiles) {
  const results: Match[] = [];
  for (const file of filenames) {
    const config = files[file].config;
    for (const { group, field, section } of fieldsFor(file)) {
      if (
        [section.label, file, group.title, field.label, field.path, field.hint].some(
          (text) => text && normalize(text).includes(query),
        )
      ) {
        results.push({ field, section });
        continue;
      }
      for (const name of names(config.doc, field.path)) {
        const path = [...field.path.split("."), name];
        const values =
          field.kind === "validators"
            ? [config.get([...path, "Alias"])]
            : field.kind === "groups"
              ? config.values(path)
              : [config.get(path)];
        if ([name, field.path + "." + name, ...values].some((text) => normalize(text).includes(query)))
          results.push({ field, section, name });
      }
    }
  }
  return results;
}

export function Navigation({ section, files, go, search, query, filter, close, shortcuts }: Props) {
  const current = useRef<HTMLButtonElement>(null);
  const q = normalize(query);
  const results = q ? searchSettings(q, files) : [];
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [section, q]);
  return (
    <aside className="library config-navigation">
      <div className="config-search">
        <label className="search field">
          <Search size={15} />
          <input
            ref={search}
            aria-label="Search settings"
            value={query}
            placeholder="Search settings…"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => filter(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault();
                filter("");
              }
              if (event.key === "Enter" && results[0])
                go(results[0].section, results[0].field.path, results[0].name);
            }}
          />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => filter("")}>
              <X size={14} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </label>
        {close && (
          <IconButton label="Close settings" onClick={close}>
            <X size={17} />
          </IconButton>
        )}
      </div>
      <div className="library-scroll">
        {q && !results.length && (
          <div className="no-results">
            <Search size={20} />
            No matching settings<button onClick={() => filter("")}>Clear search</button>
          </div>
        )}
        {filenames.map((file) => {
          const pages = sections.filter((s) => s.file === file);
          const matches = results.filter((r) => r.section.file === file);
          const { issues, custom } = files[file].config;
          if (q && !matches.length) return null;
          return (
            <section key={file} className="config-tree">
              <button type="button" className="config-filename" onClick={() => go(pages[0])}>
                <FileCog size={15} />
                {file}
              </button>
              {q
                ? matches.map(({ field, section, name }) => (
                    <button
                      type="button"
                      key={field.path + "." + name}
                      className="config-match"
                      onClick={() => go(section, field.path, name)}
                    >
                      <span>
                        {section.label} · {name ?? field.label}
                      </span>
                      <code>
                        {field.path}
                        {name && "." + name}
                      </code>
                    </button>
                  ))
                : pages.map((item) => {
                    const Icon = icons.get(item.icon);
                    const paths = item.groups.flatMap((group) =>
                      group.fields.map((field) => field.path),
                    );
                    return (
                      <button
                        type="button"
                        className="config-page"
                        aria-label={item.label}
                        key={item.id}
                        onClick={() => go(item)}
                        aria-current={item === section ? "page" : undefined}
                        ref={item === section ? current : undefined}
                      >
                        {Icon ? <Icon size={16} /> : <Item name={item.icon} size={18} />}
                        {item.label}
                        {issues.some((error) => paths.includes(error.path)) ? (
                          <TriangleAlert className="warn" size={14} />
                        ) : (
                          paths.some((path) => custom.has(path)) && (
                            <i title="Custom settings" className="draft-dot" />
                          )
                        )}
                      </button>
                    );
                  })}
            </section>
          );
        })}
      </div>
      <div className="library-footer">
        <a href="https://cyr1en.gitbook.io/commandprompter/" target="_blank" rel="noopener noreferrer">
          <BookOpen /> Documentation
          <ArrowUpRight />
        </a>
        <button type="button" onClick={shortcuts}>
          <Keyboard />
          Keyboard shortcuts<kbd>?</kbd>
        </button>
      </div>
    </aside>
  );
}

export function FileOverview({
  ws,
  go,
  restore,
}: {
  ws: ConfigWorkspace;
  go: Navigate;
  restore: () => void;
}) {
  const { issues, custom, file } = ws.config;
  const fields = fieldsFor(file);
  return (
    <section className="config-card file-overview">
      <h2>
        <FileCheck2 size={18} />
        File overview
      </h2>
      <div className="overview-row">
        Validation
        {issues.length ? (
          <span className="warn">
            <TriangleAlert size={14} />
            {issues.length} to fix
          </span>
        ) : (
          <span className="config-valid">
            <Check size={15} />
            Checks passed
          </span>
        )}
      </div>
      {issues.length > 0 && (
        <div className="overview-items">
          {issues.map(({ path, message, name }, index) => {
            const entry = fields.find((t) => t.field.path === path);
            return (
              entry && (
                <button type="button" key={index} onClick={() => go(entry.section, path, name)}>
                  <span>
                    {entry.section.label} · {name ?? entry.field.label}
                    <small>{message}</small>
                  </span>
                  <ChevronRight size={14} />
                </button>
              )
            );
          })}
        </div>
      )}
      <div className="overview-row">
        Custom settings<span>{custom.size}</span>
      </div>
      {custom.size > 0 && (
        <div className="overview-items">
          {fields
            .filter(({ field }) => custom.has(field.path))
            .map(({ field, section, group }) => (
              <button
                type="button"
                key={field.path}
                title={field.path}
                onClick={() => go(section, field.path)}
              >
                <span>
                  {group.icon ? group.title : section.label} · {field.label}
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
        </div>
      )}
      <p className={"hint" + (!ws.saved ? " warn" : "")}>
        {ws.saved ? "Changes stay in this browser." : "Storage unavailable. Export before leaving."}{" "}
        Export <code>{file}</code> to apply it on your server.
      </p>
      {ws.config.source !== ws.config.defaults.source && (
        <button type="button" className="link" onClick={restore}>
          Restore file defaults
        </button>
      )}
    </section>
  );
}
