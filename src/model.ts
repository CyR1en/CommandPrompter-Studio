import { z } from "zod";
import { parseTree, printParseErrorCode, type Node, type ParseError } from "jsonc-parser";

// The static site disallows dynamic script evaluation. Skip Zod's runtime
// code-generation probe so parsing also stays quiet under strict CSPs.
z.config({ jitless: true });

// A draft can have temporarily incomplete fields. Structure is checked at the
// boundary, content is checked live. Never silently strip unknown JSON keys.
const text = z.string();
const int = z.int32();
const bool = z.boolean();
const control = z.strictObject({
  show: bool,
  button_text: text,
  button_icon: text,
  button_hover_text: text,
  custom_model_data: int,
  item_model: text.optional(),
});
const navButton = control.extend({ slot: int });
const anvilButton = control.extend({ damage: int.optional() });
const behavior = z.strictObject({
  validator: text.optional(),
  sensitive: bool.optional(),
  answer_type: z.enum(["INTEGER", "STRING", "NONE"]).optional(),
  timeout: int.optional(),
  flags: z.record(text, text).optional(),
  break_if: text.optional(),
});
const common = {
  id: text,
  sanitize: bool.optional(),
  behavior: behavior.optional(),
  title_display: z.strictObject({ main: text, sub: text.nullish(), ticks: int.nullish() }).optional(),
};
const cancel = z.strictObject({ send: bool, message: text, clickable: bool, hover_message: text });
const button = z.strictObject({ label: text, tooltip: text.optional() });
const actionButton = button.extend({ return: text.optional() });
const content = z.strictObject({
  type: z.enum(["plain_message", "item"]),
  content: text.optional(),
  material: text.optional(),
  width: int.optional(),
  amount: int.optional(),
  item_model: text.optional(),
});
const row = z.strictObject({
  label: text,
  validator: text.optional(),
  input_type: z.enum(["text", "number", "choice"]),
  constraints: z.array(z.union([text, z.number()])).optional(),
  max_length: int.optional(),
  max_lines: int.optional(),
  width: int.optional(),
});
const layout = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("confirmation"),
    confirm_action: button,
    cancel_action: button.optional(),
    max_buttons: int.optional(),
  }),
  z.strictObject({
    type: z.literal("multi_action"),
    columns: int,
    actions: z.array(actionButton).optional(),
    actions_source: z.literal("tab_completion").optional(),
    exit_action: button.optional(),
    max_buttons: int.optional(),
  }),
]);
const prompt = z.discriminatedUnion("type", [
  z.strictObject({
    ...common,
    type: z.literal("anvil"),
    title: text,
    prompt_text: text,
    left_button: anvilButton,
    right_button: anvilButton,
  }),
  z.strictObject({ ...common, type: z.literal("chat"), prompt_text: text, cancel }),
  z.strictObject({
    ...common,
    type: z.literal("sign"),
    prompt_text: text,
    default_lines: z.array(text).max(4).optional(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("player_ui"),
    prompt_text: text,
    filter: text.optional(),
    cancel_button: navButton.optional(),
    next_button: navButton.optional(),
    previous_button: navButton.optional(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("confirmation"),
    prompt_text: text,
    mode: text.optional(),
    title: text.optional(),
    confirm_text: text.optional(),
    cancel_text: text.optional(),
    value_mode: bool.optional(),
    sound: text.optional(),
    timeout: int.optional(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("item"),
    prompt_text: text,
    source: text.optional(),
    output: text.optional(),
    category: text.optional(),
    sound: text.optional(),
    timeout: int.optional(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("dialog"),
    title: text,
    dialog_type: layout,
    base: z
      .strictObject({ body: z.array(content).optional(), inputs: z.array(row).optional() })
      .optional(),
  }),
]);

const action = z.strictObject({
  command: text,
  execute_as: z.enum(["player", "console"]),
  delay_ticks: int.optional(),
  allow_args: bool.optional(),
});
const lifecycle = { id: text, execution_policy: z.enum(["on_complete", "on_cancel"]) };
const post = action.extend(lifecycle);
const conditional = z.strictObject({
  ...lifecycle,
  condition: text,
  if_true: action.optional(),
  if_false: action.optional(),
});
const gate = z.strictObject({
  id: text,
  target: text,
  message: text,
  timeout: int.optional(),
  self_approval_policy: z.enum(["auto_approve", "require_confirm"]).optional(),
  on_deny: action.optional(),
});

export const fileSchema = z.strictObject({
  $schema: text.optional(),
  prompts: z.array(prompt),
  post_commands: z.array(post),
  approval_gates: z.array(gate).optional(),
  conditional_post_commands: z.array(conditional).optional(),
});
export type Document = z.infer<typeof fileSchema>;
export type Prompt = z.infer<typeof prompt>;
export type Action = z.infer<typeof action>;
export type Button = z.infer<typeof control>;
export type AnvilButton = z.infer<typeof anvilButton>;
export type NavButton = z.infer<typeof navButton>;
export type DialogBody = z.infer<typeof content>;
export type DialogInput = z.infer<typeof row>;
export type DialogButton = z.infer<typeof actionButton>;
export type Preset =
  | Prompt
  | (z.infer<typeof post> & { type: "post_command" })
  | (z.infer<typeof gate> & { type: "approval_gate" })
  | (z.infer<typeof conditional> & { type: "conditional_post_command" });
export type Kind = Preset["type"];
export type OfKind<K extends Kind> = Extract<Preset, { type: K }>;
export type Library = { entries: Preset[]; schema?: string; gates?: boolean; conditional?: boolean };
export const maxBytes = 1024 * 1024;
export const maxEntries = 256;

export function isPrompt(p: Preset): p is Prompt {
  return (
    p.type !== "post_command" && p.type !== "conditional_post_command" && p.type !== "approval_gate"
  );
}

export function library(doc: Document): Library {
  const entries: Preset[] = [...doc.prompts];
  for (const item of doc.post_commands) entries.push({ ...item, type: "post_command" });
  for (const item of doc.approval_gates ?? []) entries.push({ ...item, type: "approval_gate" });
  for (const item of doc.conditional_post_commands ?? [])
    entries.push({ ...item, type: "conditional_post_command" });
  return {
    entries,
    schema: doc.$schema,
    gates: !!doc.approval_gates,
    conditional: !!doc.conditional_post_commands,
  };
}
export function serialize(lib: Library): Document {
  const doc: Document = { prompts: [], post_commands: [] };
  if (lib.schema !== undefined) doc.$schema = lib.schema;
  if (lib.gates) doc.approval_gates = [];
  if (lib.conditional) doc.conditional_post_commands = [];
  for (const entry of lib.entries) {
    if (isPrompt(entry)) doc.prompts.push(entry);
    else {
      const { type, ...raw } = entry;
      // Narrow the discriminated objects before removing the editor-only type.
      if (type === "post_command" && "command" in raw) doc.post_commands.push(raw);
      if (type === "approval_gate" && "target" in raw) (doc.approval_gates ??= []).push(raw);
      if (type === "conditional_post_command" && "condition" in raw)
        (doc.conditional_post_commands ??= []).push(raw);
    }
  }
  return doc;
}
export function rawEntry(entry: Preset) {
  if (isPrompt(entry)) return entry;
  const { type: _, ...raw } = entry;
  return raw;
}
export function pretty(value: unknown) {
  return JSON.stringify(value, null, 2) + "\n";
}
export function bytes(input: string) {
  return new TextEncoder().encode(input).length;
}
export function exportText(lib: Library) {
  const file = serialize(lib);
  const indented = pretty(file);
  return bytes(indented) <= maxBytes ? indented : JSON.stringify(file);
}
export function reference(p: Preset, [open, close]: readonly [string, string] = ["<", ">"]) {
  if (isPrompt(p)) return open + "@" + p.id + close;
  if (p.type === "approval_gate") return open + "!gate:@" + p.id + close;
  return open + (p.execution_policy === "on_cancel" ? "!!@" : "!@") + p.id + close;
}

function checkKeys(node: Node) {
  if (!node.children) return;
  const keys = new Set<string>();
  for (const child of node.children) {
    if (child.type === "property") {
      const key: unknown = child.children?.[0].value;
      if (typeof key === "string") {
        if (keys.has(key)) throw new Error('Duplicate JSON key "' + key + '".');
        if (key === "__proto__") throw new Error("Unsupported property name __proto__.");
        keys.add(key);
      }
    }
    checkKeys(child);
  }
}

function readJson(source: string): unknown {
  if (bytes(source) > maxBytes) throw new Error("File exceeds the plugin’s 1 MiB limit.");
  const trimmed = source.trim();
  if (!trimmed) throw new Error("Choose a file or paste its JSON first.");
  const errors: ParseError[] = [];
  const tree = parseTree(trimmed, errors, { disallowComments: true });
  const issue = errors[0];
  if (issue) {
    const at = trimmed.slice(0, issue.offset).split("\n");
    throw new Error(
      "Line " +
        at.length +
        ", column " +
        (at.at(-1)!.length + 1) +
        " · " +
        printParseErrorCode(issue.error).replace(/([a-z])([A-Z])/g, "$1 $2"),
    );
  }
  if (!tree) throw new Error("Expected a JSON object.");
  checkKeys(tree);
  return JSON.parse(trimmed);
}

function checked<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new Error((issue.path.join(".") || "Document") + " · " + issue.message);
}

function normalize(value: unknown) {
  if (typeof value !== "object" || !value || Array.isArray(value)) return value;
  const raw: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  if (raw.type === "item") {
    if ("output_format" in raw && !("output" in raw)) {
      raw.output = raw.output_format;
      delete raw.output_format;
    }
    if ("sound_key" in raw && !("sound" in raw)) {
      raw.sound = raw.sound_key;
      delete raw.sound_key;
    }
  }
  if ("on_deny_action" in raw && !("on_deny" in raw)) {
    raw.on_deny = raw.on_deny_action;
    delete raw.on_deny_action;
  }
  return raw;
}

export function parseEntry(source: string, kind: Kind): Preset {
  const value = normalize(readJson(source));
  if (kind === "post_command") return { ...checked(post, value), type: kind };
  if (kind === "approval_gate") return { ...checked(gate, value), type: kind };
  if (kind === "conditional_post_command") return { ...checked(conditional, value), type: kind };
  return checked(prompt, value);
}

export function parseFile(source: string): Library {
  const data = readJson(source);
  if (typeof data !== "object" || data === null || Array.isArray(data))
    throw new Error("Expected a presets.json object.");
  if ("type" in data) return { entries: [checked(prompt, normalize(data))] };
  if (!(
    "prompts" in data ||
    "post_commands" in data ||
    "approval_gates" in data ||
    "conditional_post_commands" in data
  )) {
    throw new Error("Expected a presets.json file or one prompt with a type and ID.");
  }
  const result = { prompts: [], post_commands: [], ...data };
  if (Array.isArray(result.prompts)) result.prompts = result.prompts.map(normalize);
  if ("approval_gates" in result && Array.isArray(result.approval_gates))
    result.approval_gates = result.approval_gates.map(normalize);
  return library(checked(fileSchema, result));
}
