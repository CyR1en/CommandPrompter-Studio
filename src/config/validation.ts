import { isMap, isNode, isScalar, isSeq, Scalar, type YAMLMap } from "yaml";
import { materialKey } from "../templates";
import items from "../generated/items.json";
import { parts, type Path, type YamlFile } from "./document";
import { aliases, fieldsFor, screenTypes, type Field } from "./fields";

const materials = new Set(items.names.filter((name) => !name.startsWith("head_")));
export const signs = [...materials].filter((name) => name.endsWith("_sign"));
export const checked = (value: string) => /^(true|on|yes)$/i.test(value);

// RecordConfigLoader fills missing or null fields. Quoted 'null' is literal text.
function implicitNull(node: unknown) {
  return isScalar(node) && node.type === Scalar.PLAIN && /^(?:~|null|Null|NULL)?$/.test(String(node));
}
function booleanValue(node: unknown, value: string) {
  return (
    /^(true|false)$/i.test(value) ||
    (isScalar(node) && node.type === Scalar.PLAIN && /^(yes|no|on|off)$/i.test(value))
  );
}

function checkField(field: Field, value: string, node: unknown) {
  const n = Number(value);
  switch (field.kind) {
    case "toggle":
      if (!booleanValue(node, value)) return "Choose on or off.";
      break;
    case "number": {
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ||
        !Number.isFinite(n) ||
        !Number.isFinite(Math.fround(n))
      )
        return "Enter a finite number.";
      const plain = isScalar(node) && node.type === Scalar.PLAIN;
      if (
        !field.decimal &&
        (!Number.isInteger(n) || !(plain ? /^[+-]?\d+(?:\.0*)?$/ : /^[+-]?\d+$/).test(value))
      )
        return "Enter a whole number.";
      if (plain && /^[+-]?0+\d{2,}$/.test(value))
        return "Remove leading zeros so YAML reads this as a decimal number.";
      const min = field.min ?? (field.decimal ? -Infinity : -2147483648);
      const max = field.max ?? (field.decimal ? Infinity : 2147483647);
      if (n < min || n > max) return "Enter a value from " + min + " to " + max + ".";
      break;
    }
    case "choice":
      if (!field.options.some((option) => option.value.toLowerCase() === value.toLowerCase()))
        return "Choose one of the available options.";
      break;
    case "sign":
      if (
        !signs.includes(
          materialKey(value)
            .replace("_wall_sign", "_sign")
            .replace("_wall_hanging_sign", "_hanging_sign"),
        )
      )
        return "Choose a sign material.";
      break;
    case "material":
      if (!materials.has(materialKey(value))) return "Choose a valid item material.";
      break;
    case "model":
      if (
        value &&
        (value === "0" ||
          !/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(value) ||
          (value.includes(":") ? value : "minecraft:" + value).length > 256)
      )
        return "Use a lowercase item model such as pack:ui/menu, or leave empty.";
      break;
    case "locale":
      if (!value.trim()) return "Enter a language code.";
      break;
    case "commands":
      if (
        isSeq(node) &&
        node.items.some((v) => implicitNull(v) || !String(v).trim() || String(v).startsWith("/"))
      )
        return "Use command names without a leading slash.";
      break;
    case "warnings":
      if (
        isSeq(node) &&
        node.items.some(
          (v) =>
            !isScalar(v) ||
            v.type !== Scalar.PLAIN ||
            !/^[1-9]\d*$/.test(String(v)) ||
            Number(v.value) > 3600,
        )
      )
        return "Use whole seconds from 1 to 3,600 without quotes.";
      break;
  }
}

function promptSyntax(get: (path: string) => string) {
  const open = get("Syntax.Prompt.Open"),
    close = get("Syntax.Prompt.Close");
  const regex = get("Argument-Regex");
  if (open === "<" && close === ">" && regex !== "<.*?>" && /\S/.test(regex)) {
    // ParserConfig.fromArgumentRegex uses Java String.trim() and charAt().
    let start = 0,
      end = regex.length;
    while (start < end && regex.charCodeAt(start) <= 0x20) start++;
    while (end > start && regex.charCodeAt(end - 1) <= 0x20) end--;
    if (end - start >= 3) return { open: regex[start], close: regex[end - 1], legacy: true };
  }
  return { open, close, legacy: false };
}

export function promptTokens(get: (path: string) => string): [string, string] {
  const { open, close } = promptSyntax(get);
  return [open, close];
}

export type Issue = { path: string; message: string; name?: string };
function checkEntries(map: YAMLMap, field: Field, issues: Issue[]) {
  const seen = new Set<string>();
  for (const { key, value } of map.items) {
    const name = String(key);
    const flag = (message: string) => issues.push({ path: field.path, name, message });
    if (!name.trim()) flag("Enter a name for this entry.");
    if (field.kind === "validators" && isMap(value)) {
      const read = (key: string) => {
        const node = value.get(key, true);
        return implicitNull(node) ? "" : String(node ?? "");
      };
      const alias = read("Alias"),
        regex = read("Regex"),
        online = read("Online-Player");
      if (!alias.trim()) flag("Enter an alias.");
      else if (seen.has(alias)) flag("Another validator already uses “" + alias + "”.");
      seen.add(alias);
      if (!regex.trim() && !read("JS-Expression").trim() && !checked(online))
        flag("Add a regex, expression or online player check.");
      if (online && !booleanValue(value.get("Online-Player", true), online))
        flag("Choose on or off for the online player check.");
      // Java patterns can use syntax that JavaScript doesn't know. Catch broken
      // brackets in simple expressions without running a pattern against input.
      if (regex && !/\\[QE]|\(\?|[+*?}]\+/.test(regex)) {
        try {
          new RegExp(regex);
        } catch {
          flag("Check the regex for unmatched brackets or invalid repetition.");
        }
      }
    } else if (field.kind === "mappings") {
      const key = name.trim().toLowerCase();
      if (aliases.includes(key) || seen.has(key))
        flag("Choose an unused prefix. Built-in prefixes are reserved.");
      seen.add(key);
      if (!screenTypes.includes(String(value).trim().toUpperCase())) flag("Select a built-in screen.");
    } else if (isSeq(value) && value.items.some((v) => implicitNull(v) || !String(v).trim()))
      flag("Remove empty permissions.");
  }
}

export function inspectConfig(config: YamlFile, defaults: YamlFile) {
  const { doc, file } = config;
  // Form fields, search results and preview aliases all read the same immutable mappings.
  // Index them on demand for the current snapshot, keeping the YAML tree untouched.
  const indexes = new Map<YAMLMap, Map<string, unknown>>();
  function lookup(keys: readonly (string | number)[]) {
    let node: unknown = doc.contents;
    for (const key of keys) {
      if (isMap(node)) {
        let index = indexes.get(node);
        if (!index) {
          index = new Map(node.items.map(({ key, value }) => [String(key), value]));
          indexes.set(node, index);
        }
        // A flow mapping can omit the value entirely. Match YAMLMap.get for those pairs.
        node = index.get(String(key)) ?? undefined;
      } else if (isSeq(node)) node = node.get(key, true);
      else return;
    }
    return node;
  }
  const get = (path: Path) => {
    const key = parts(path);
    const node = lookup(key);
    if (node !== undefined && !implicitNull(node)) return String(node);
    return String((typeof path === "string" ? defaults.doc.getIn(key) : undefined) ?? "");
  };
  // A bare key such as {Ignored-Commands} exists but has no sequence to append to or remove from.
  const hasStoredList = (path: Path) => isSeq(lookup(parts(path)));
  const values = (path: Path) => {
    const key = parts(path);
    const node = lookup(key) ?? (typeof path === "string" ? defaults.doc.getIn(key, true) : undefined);
    return isSeq(node) ? node.items.map(String) : [];
  };
  const issues: Issue[] = [];
  const custom = new Set<string>();
  const error = (path: string, message: string) => issues.push({ path, message });
  for (const { field } of fieldsFor(file)) {
    const { path, kind } = field;
    const key = parts(path);
    const actual = lookup(key),
      activeDefault = defaults.doc.getIn(key, true);
    const entries = kind === "groups" || kind === "validators" || kind === "mappings";
    if (entries) {
      if (isMap(actual)) checkEntries(actual, field, issues);
    } else {
      const message = checkField(field, get(path), actual);
      if (message) error(path, message);
    }
    if (!entries && (!actual || implicitNull(actual))) continue;
    const serialize = (node: unknown) => (isNode(node) ? JSON.stringify(node.toJSON()) : undefined);
    if (serialize(actual) !== serialize(activeDefault)) custom.add(path);
  }
  if (file === "config.yml") {
    const { open, close, legacy } = promptSyntax(get);
    const syntax = fieldsFor(file)
      .filter(({ field }) => field.path.startsWith("Syntax."))
      .map(({ field: { path, label } }) => ({
        path: legacy && path.startsWith("Syntax.Prompt.") ? "Argument-Regex" : path,
        label,
        token: path === "Syntax.Prompt.Open" ? open : path === "Syntax.Prompt.Close" ? close : get(path),
      }));
    for (const entry of syntax) {
      const { path, token, label } = entry;
      if (!token || token.length > 16 || /[\s\x00-\x1f\x7f"']/.test(token)) {
        error(path, label + " must use 1–16 characters without spaces, control characters or quotes.");
        continue;
      }
      const overlap = syntax.find(
        (other) =>
          other !== entry &&
          other.token &&
          (other.token.startsWith(token) || token.startsWith(other.token)),
      );
      if (overlap) error(path, label + " must not overlap " + overlap.label.toLowerCase() + ".");
    }
  } else {
    const number = "DialogUI.Defaults.Number.";
    const min = Math.fround(Number(get(number + "Min"))),
      max = Math.fround(Number(get(number + "Max")));
    if (min >= max || !Number.isFinite(Math.fround(min + max)))
      error(number + "Max", "Use a maximum above the minimum with a finite midpoint.");
    if (Math.fround(Number(get(number + "Step"))) <= 0)
      error(number + "Step", "Step must be greater than zero.");
    const distinct = (paths: string[], message: string) => {
      for (const path of paths)
        if (paths.some((p) => p !== path && Number(get(p)) === Number(get(path)))) error(path, message);
    };
    distinct(
      ["Confirm", "Cancel", "Info"].map((name) => "ConfirmationUI.GUI." + name + "-Item.Slot"),
      "Choose a different slot for each item.",
    );
    distinct(
      ["Previous", "Next", "Cancel", "Search"].map((name) => "PlayerUI." + name + ".Column"),
      "Use a different column for each button.",
    );
  }
  return { ...config, defaults, get, values, hasStoredList, issues, custom };
}
export type Config = ReturnType<typeof inspectConfig>;
