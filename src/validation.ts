import {
  bytes,
  exportText,
  isPrompt,
  maxEntries,
  maxBytes,
  type Library,
  type Preset,
  type Button,
  type Action,
} from "./model";
import { materialKey } from "./templates";
import items from "./generated/items.json";

export type Problem = { index: number; message: string };
const itemSet = new Set(items.names.filter((name) => !name.startsWith("head_")));
const resource = /^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/;
const key = /^[a-z0-9_.-]{1,64}$/;
function inRange(value: number | null | undefined, min: number, max: number) {
  return value == null || (Number.isInteger(value) && value >= min && value <= max);
}
function validText(value: string) {
  return !!value.trim() && !/[\u0000-\u001f\u007f]/.test(value) && value.length <= 1024;
}
function validResource(value: string) {
  return resource.test(value) && value.length <= 256 && value !== "0";
}
export function checkId(id: string, type: Preset["type"], others: Preset[]) {
  if (!id.trim()) return "A preset ID is required.";
  if (/[\s<>]/u.test(id)) return "IDs cannot contain spaces or angle brackets.";
  if ((type === "approval_gate" || type === "conditional_post_command") && !key.test(id))
    return "Use 1–64 lowercase letters, numbers, dots, hyphens or underscores.";
  if (others.some((item) => item.id === id)) return "This ID is already in use.";
}
function checkPreset(p: Preset, warn: (message: string) => void) {
  function button(b?: Button & { slot?: number; damage?: number }) {
    if (!b) return;
    if (!itemSet.has(materialKey(b.button_icon))) warn("Select a valid item material.");
    if (!inRange(b.slot, 0, 8)) warn("Button slots must be between 0 and 8.");
    if (!inRange(b.damage, 0, 2147483647) || !inRange(b.custom_model_data, 0, 2147483647))
      warn("Damage and model data must be nonnegative integers.");
    if (b.item_model !== undefined && !validResource(b.item_model))
      warn("Enter a valid item model, such as pack:ui/icon.");
  }
  function command(a?: Action) {
    if (!a) return;
    if (!validText(a.command)) warn("Enter a single-line command of up to 1,024 characters.");
    if (!inRange(a.delay_ticks, 0, 72000)) warn("Delay must be 0–72,000 ticks.");
  }
  if ("timeout" in p && !inRange(p.timeout, 1, 3600)) warn("Timeout must be 1–3,600 seconds.");
  if (isPrompt(p)) {
    if (p.behavior?.validator !== undefined && !p.behavior.validator.trim())
      warn("Enter a validator alias or clear it.");
    if (p.behavior?.break_if !== undefined && !p.behavior.break_if.trim())
      warn("Enter a condition or clear it.");
    if (!inRange(p.behavior?.timeout, 1, 3600)) warn("Timeout must be 1–3,600 seconds.");
    if (!inRange(p.title_display?.ticks, 1, 2147483647))
      warn("Title duration must be a positive whole number.");
    if ("prompt_text" in p && p.type !== "anvil" && p.type !== "confirmation" && !p.prompt_text.trim())
      warn("Enter prompt text.");
    if ((p.type === "anvil" || p.type === "dialog") && !p.title.length) warn("Enter a title.");
  }
  switch (p.type) {
    case "anvil":
      button(p.left_button);
      button(p.right_button);
      break;
    case "chat":
      if (p.cancel.send && !p.cancel.message.length) warn("Enter a cancel label.");
      break;
    case "confirmation":
      if (p.mode !== undefined && !["gui", "dialog", "chat"].includes(p.mode.toLowerCase()))
        warn("Choose a confirmation mode.");
      break;
    case "player_ui":
      button(p.cancel_button);
      button(p.previous_button);
      button(p.next_button);
      break;
    case "item": {
      const source = p.source?.toLowerCase() ?? "inventory";
      const format = p.output?.toLowerCase() ?? "key";
      if (!["inventory", "inv", "hand", "mainhand", "armor", "catalog"].includes(source))
        warn("Choose a valid item source.");
      if (!["key", "material", "slot", "amount"].includes(format)) warn("Choose a valid output format.");
      if (source === "catalog" && format === "slot") warn("Catalog items have no inventory slot.");
      if (p.category !== undefined && (source !== "catalog" || !key.test(p.category)))
        warn("Use a lowercase catalog category with up to 64 characters, only for a catalog.");
      if (p.sound !== undefined && !validResource(p.sound))
        warn("Use a sound key such as minecraft:block.note_block.pling.");
      break;
    }
    case "dialog": {
      const dt = p.dialog_type;
      if (!inRange(dt.max_buttons, 1, 2147483647)) warn("Maximum buttons must be at least one.");
      if (dt.type === "confirmation") {
        if (!dt.confirm_action.label.trim() || (dt.cancel_action && !dt.cancel_action.label.trim()))
          warn("Enter a label for each dialog button.");
      } else {
        if (!inRange(dt.columns, 1, 2147483647)) warn("Set at least one column.");
        if (!!dt.actions === !!dt.actions_source || (dt.actions && !dt.actions.length))
          warn("Choose tab completion or add at least one action.");
        if (dt.actions?.some((a) => !a.label.trim()) || (dt.exit_action && !dt.exit_action.label.trim()))
          warn("Enter a label for each action.");
      }
      p.base?.body?.forEach((part, i) => {
        const field = "Body " + (i + 1) + " · ";
        if (part.type === "item" && !itemSet.has(materialKey(part.material ?? "")))
          warn(field + "Select an item material.");
        if (!inRange(part.amount, 1, 2147483647)) warn(field + "Enter a positive amount.");
        if (!inRange(part.width, 1, 1024)) warn(field + "Width must be 1–1,024.");
        if (part.item_model !== undefined && !validResource(part.item_model))
          warn(field + "Invalid item model.");
      });
      p.base?.inputs?.forEach((row, i) => {
        const field = "Input " + (i + 1) + " · ";
        if (row.validator !== undefined && !row.validator.trim())
          warn(field + "Enter a validator alias or clear it.");
        if (!row.label.trim()) warn(field + "Enter a label.");
        if (
          !inRange(row.max_length, 1, 8192) ||
          !inRange(row.max_lines, 1, 16) ||
          !inRange(row.width, 1, 1024)
        )
          warn(field + "Check the text length, lines and width.");
        if (row.input_type === "choice" && !row.constraints?.some((o) => String(o).trim()))
          warn(field + "Add at least one choice.");
        if (row.input_type === "number") {
          const [min = 0, max = 100, step = 1, initial] = row.constraints?.map(Number) ?? [];
          if (
            ![min, max, step].every(Number.isFinite) ||
            min >= max ||
            step <= 0 ||
            (initial !== undefined && (!Number.isFinite(initial) || initial < min || initial > max))
          )
            warn(field + "Check the range, interval and initial value.");
        }
      });
      break;
    }
    case "post_command":
      command(p);
      break;
    case "conditional_post_command":
      if (!validText(p.condition)) warn("Enter a condition of up to 1,024 characters.");
      if (!p.if_true && !p.if_false) warn("Enable at least one branch.");
      command(p.if_true);
      command(p.if_false);
      break;
    case "approval_gate":
      if (!validText(p.target) || !validText(p.message))
        warn("Target and message must be 1–1,024 characters on one line.");
      if (p.on_deny?.delay_ticks) warn("Denial commands cannot be delayed.");
      command(p.on_deny);
      break;
    case "sign":
      break;
  }
}
export function validate(lib: Library) {
  const problems: Problem[] = [];
  const ids = new Set<string>();
  const counts = new Map<string, number>();
  lib.entries.forEach((p, index) => {
    const warn = (message: string) => problems.push({ index, message });
    const idError = checkId(p.id, p.type, []);
    if (idError) warn(idError);
    if (ids.has(p.id)) warn("Duplicate ID. Every preset and action needs a unique ID.");
    ids.add(p.id);
    const category = isPrompt(p) ? "prompts" : p.type;
    const count = (counts.get(category) ?? 0) + 1;
    counts.set(category, count);
    if (count === maxEntries + 1) warn("Maximum 256 entries per category.");
    checkPreset(p, warn);
  });
  if (bytes(exportText(lib)) > maxBytes)
    problems.push({ index: -1, message: "This file exceeds the plugin’s 1 MiB limit." });
  return problems;
}
