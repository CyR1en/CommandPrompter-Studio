import type { PreviewDefaults } from "./sample";
import { isPrompt, type Preset } from "../model";

export type SampleValue = string | string[] | null;
export type SampleFeedback = { text: string; status: "ok" | "cancel" | "error"; answers?: string[] };

// Keep individual form inputs separate, as the plugin validates each answer
// independently.
export function sampleFeedback(
  p: Preset,
  value: SampleValue,
  defaults: PreviewDefaults = {},
): SampleFeedback {
  const { cancelKeyword = "cancel", maxAnswerLength = 256 } = defaults;
  if (value === null) return { text: "Cancelled", status: "cancel" };
  const answers = Array.isArray(value) ? value : [value];
  if (!isPrompt(p)) return { text: answers.join(" · "), status: "ok" };
  if (p.type === "confirmation" && !p.value_mode) return { text: "Confirmed", status: "ok" };
  const result: string[] = [];
  for (const answer of answers) {
    let single = answer.replace(/\r\n|[\n\r\u2028\u2029]/g, " ").replace(/[\u0000-\u001f\u007f]/g, "");
    if (p.type === "anvil") single = single.trim();
    const stripped = single.replace(/[§&][0-9a-fklmnor]/gi, "");
    if (
      (p.type === "anvil" || p.type === "chat" || p.type === "sign") &&
      stripped.trim().toLowerCase() === cancelKeyword.toLowerCase()
    ) {
      return { text: "Cancelled", status: "cancel" };
    }
    if (single.length > maxAnswerLength)
      return {
        text: "Input exceeds maximum length of " + maxAnswerLength + " characters.",
        status: "error",
      };
    const clean = p.sanitize === false ? single : stripped.replace(/[{}\[\]<>()$§&]+/g, "").trim();
    if (
      p.behavior?.answer_type === "INTEGER" &&
      (!/^-?\d+$/.test(clean) || Number(clean) < -2147483648 || Number(clean) > 2147483647)
    ) {
      return { text: "Please enter a valid integer.", status: "error" };
    }
    if (p.behavior?.answer_type === "STRING" && !clean.trim())
      return { text: "Input cannot be empty.", status: "error" };
    result.push(clean);
  }
  const display = result.map((answer) => answer || "(empty)").join(" · ");
  return {
    text: result.length
      ? (result.length > 1 ? "Sample answers · " : "Sample answer · ") + display
      : "Confirmed",
    status: "ok",
    answers: result,
  };
}
