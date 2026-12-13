import {
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  Scalar,
  stringify,
  visit,
  type Document,
} from "yaml";
import { bytes, maxBytes } from "../model";
import { fieldsFor, filenames, type Filename, type Section } from "./fields";

export type Path = string | readonly (string | number)[];
export type Value = string | number | boolean;
export type YamlFile = { file: Filename; source: string; doc: Document };
export class YamlSyntaxError extends Error {
  constructor(
    message: string,
    readonly position: { line: number; col: number },
  ) {
    super("Line " + position.line + ", column " + position.col + " · " + message);
  }
}
export type Edit =
  | { kind: "set"; path: Path; value: Value | Value[] | Record<string, Value> }
  | { kind: "append"; path: Path; values: Value[] }
  | { kind: "remove"; path: Path }
  | { kind: "rename"; path: Path; name: string }
  | { kind: "reset"; path: string; defaults: YamlFile };

export function parts(path: Path) {
  // Only schema paths use dots. User-defined names can contain literal dots.
  return typeof path === "string" ? path.split(".") : [...path];
}

const roots = filenames.map((file) => ({
  file,
  keys: new Set(fieldsFor(file).map(({ field }) => field.path.split(".")[0])),
}));

export function names(doc: Document, path: Path) {
  const map = doc.getIn(parts(path), true);
  return isMap(map) ? map.items.map(({ key }) => String(key)) : [];
}

// Locate keys in the parsed document, including quoted keys and reordered files.
// CodeMirror counts CRLF as one line break, so pass a line rather than an offset.
export function sectionLine(config: YamlFile, section: Section) {
  if (config.file !== section.file) return;
  for (const { fields } of section.groups) {
    for (const { path } of fields) {
      const keys = parts(path);
      const parent = config.doc.getIn(keys.slice(0, -1), true);
      if (!isMap(parent)) continue;
      const key = parent.items.find((pair) => String(pair.key) === keys.at(-1))?.key;
      if (isScalar(key) && key.range)
        return config.source.slice(0, key.range[0]).split(/\r\n?|\n/).length;
    }
  }
}

function requireShape(node: unknown, path: string, shape: "list" | "map" | "value") {
  if (node === undefined) return;
  if (shape === "list" && isSeq(node) && node.items.every((v) => isScalar(v))) return;
  if (shape === "map" && isMap(node)) return;
  if (shape === "value" && isScalar(node)) return;
  const expected =
    shape === "list" ? "a list of values" : shape === "map" ? "a mapping" : "a single value";
  throw new Error(path + " must be " + expected + ".");
}

export function readYaml(source: string, expected?: Filename): YamlFile {
  if (bytes(source) > maxBytes) throw new Error("Use a YAML file up to 1 MiB.");
  if (!source.trim()) throw new Error("Choose a file or paste YAML first.");
  // Keep the original spelling of text like 007 and on. CommandPrompter reads
  // text keys and converts each setting according to its own declared type.
  const lineCounter = new LineCounter();
  const doc = parseDocument(source, {
    schema: "failsafe",
    stringKeys: true,
    resolveKnownTags: false,
    lineCounter,
    // Check string keys in one pass below. The parser compares each key against every prior key.
    uniqueKeys: false,
  });
  const error = doc.errors[0] ?? doc.warnings[0];
  if (error) {
    const start = error.linePos?.[0];
    if (start) throw new YamlSyntaxError(error.message.split(" at line ")[0], start);
    throw new Error(error.message);
  }
  if (!isMap(doc.contents)) throw new Error("Expected a YAML mapping of settings at the top level.");
  visit(doc, {
    Node(key, node, path) {
      if (
        isAlias(node) ||
        node.anchor ||
        node.tag ||
        (key === "key" && isScalar(node) && node.value === "<<")
      )
        throw new Error("Expand YAML anchors, aliases, tags and merge keys before editing.");
      if (path.length > 100) throw new Error("This YAML is nested too deeply.");
      if (isMap(node)) {
        const seen = new Set<string>();
        for (const { key } of node.items) {
          if (!isScalar(key) || !key.range) throw new Error("Use string keys in YAML mappings.");
          const name = String(key);
          if (seen.has(name))
            throw new YamlSyntaxError("Map keys must be unique", lineCounter.linePos(key.range[0]));
          seen.add(name);
        }
      }
    },
  });
  const entries = doc.contents.items;
  const matches = roots.filter(({ keys }) => entries.some(({ key }) => keys.has(String(key))));
  if (matches.length > 1) throw new Error("Keep config.yml and prompt-config.yml in separate files.");
  const file = matches[0]?.file ?? (doc.contents.items.length === 0 ? expected : undefined);
  if (!file)
    throw new Error("No CommandPrompter settings found. Choose config.yml or prompt-config.yml.");
  if (expected && file !== expected) throw new Error("These settings belong in " + file + ".");
  for (const { field } of fieldsFor(file)) {
    const path = parts(field.path);
    for (let i = 1; i < path.length; i++) {
      const parent = path.slice(0, i);
      requireShape(doc.getIn(parent, true), parent.join("."), "map");
    }
    const node = doc.getIn(path, true);
    switch (field.kind) {
      case "validators":
      case "mappings":
      case "groups":
        requireShape(node, field.path, "map");
        if (!isMap(node)) break;
        for (const { key, value } of node.items) {
          const entry = field.path + "." + key;
          if (field.kind === "validators") {
            requireShape(value, entry, "map");
            if (!isMap(value)) continue;
            for (const child of ["Alias", "Regex", "Err-Message", "Online-Player", "JS-Expression"])
              requireShape(value.get(child, true), entry + "." + child, "value");
          } else requireShape(value, entry, field.kind === "groups" ? "list" : "value");
        }
        break;
      case "commands":
      case "warnings":
        requireShape(node, field.path, "list");
        break;
      default:
        requireShape(node, field.path, "value");
    }
  }
  return { file, source, doc };
}

// With the failsafe schema we choose the scalar style explicitly. In particular
// an entered string "no" must stay text when SnakeYAML loads it on the server.
function scalar(value: Value) {
  const node = new Scalar(String(value));
  node.type = typeof value === "string" ? Scalar.QUOTE_SINGLE : Scalar.PLAIN;
  return node;
}

export function editYaml(config: YamlFile, edit: Edit) {
  const path = parts(edit.path);
  // Most typing changes a single-line value. Keep the surrounding bytes intact,
  // including alignment, comment placement, quoting on other keys and CRLF.
  if (edit.kind === "set" && typeof edit.value !== "object") {
    const node = config.doc.getIn(path, true);
    if (
      isScalar(node) &&
      node.range &&
      node.range[0] < node.range[1] &&
      node.type !== Scalar.BLOCK_FOLDED &&
      node.type !== Scalar.BLOCK_LITERAL
    ) {
      const [start, end] = node.range;
      const encoded = stringify(scalar(edit.value), { schema: "failsafe", lineWidth: 0 }).slice(0, -1);
      if (!encoded.includes("\n")) {
        return readYaml(config.source.slice(0, start) + encoded + config.source.slice(end), config.file);
      }
    }
  }
  const doc = config.doc.clone();
  const old = doc.getIn(path, true);
  if (edit.kind === "rename") {
    const parent = doc.getIn(path.slice(0, -1), true);
    if (!isMap(parent)) throw new Error("Choose an existing entry.");
    const pair = parent.items.find(({ key }) => String(key) === path.at(-1));
    if (!pair || !isScalar(pair.key)) throw new Error("Choose an existing entry.");
    if (!edit.name.trim() || parent.has(edit.name)) throw new Error("Choose a unique name.");
    pair.key.value = edit.name;
    pair.key.type = Scalar.QUOTE_SINGLE;
  } else if (edit.kind === "remove") doc.deleteIn(path);
  else if (edit.kind === "append") {
    if (!isSeq(old)) throw new Error("Choose an existing list.");
    for (const value of edit.values) old.add(scalar(value));
  } else {
    const value =
      edit.kind === "reset"
        ? edit.defaults.doc.getIn(path, true)
        : Array.isArray(edit.value)
          ? doc.createNode(edit.value.map(scalar))
          : typeof edit.value === "object"
            ? doc.createNode(
                Object.fromEntries(Object.entries(edit.value).map(([key, v]) => [key, scalar(v)])),
              )
            : scalar(edit.value);
    if (isNode(value)) {
      const next = value.clone();
      if (isNode(old)) {
        next.comment = old.comment;
        next.commentBefore = old.commentBefore;
        next.spaceBefore = old.spaceBefore;
      }
      doc.setIn(path, next);
      // New names like "on" and "001" must remain string keys in YAML 1.1.
      if (!old && typeof edit.path !== "string") {
        const parent = doc.getIn(path.slice(0, -1), true);
        const entry = isMap(parent) && parent.items.find(({ key }) => String(key) === path.at(-1));
        if (entry) entry.key = scalar(String(path.at(-1)));
      }
    } else doc.deleteIn(path);
  }
  const source = doc.toString({ lineWidth: 0, indentSeq: false });
  return readYaml(source, config.file);
}
