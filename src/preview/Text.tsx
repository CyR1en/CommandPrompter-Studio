import { useMemo, type CSSProperties, type ReactNode } from "react";
import { MiniMessage, JsonComponentSerializer } from "minimessage-js/dist/minimessage.esm.js";
import type { JsonComponent } from "minimessage-js/types/serializer/json/types";

const mini = MiniMessage.miniMessage();
const serializer = JsonComponentSerializer.json();
export const colors = {
  black: "#000000",
  dark_blue: "#0000aa",
  dark_green: "#00aa00",
  dark_aqua: "#00aaaa",
  dark_red: "#aa0000",
  dark_purple: "#aa00aa",
  gold: "#ffaa00",
  gray: "#aaaaaa",
  dark_gray: "#555555",
  blue: "#5555ff",
  green: "#55ff55",
  aqua: "#55ffff",
  red: "#ff5555",
  light_purple: "#ff55ff",
  yellow: "#ffff55",
  white: "#ffffff",
};
const palette = new Map(Object.entries(colors));
const legacy = new Map(
  [..."0123456789abcdefklmnor"].map((code, i) => [
    code,
    [...Object.keys(colors), "obfuscated", "bold", "strikethrough", "underlined", "italic", "reset"][i],
  ]),
);

function parse(input: string): JsonComponent {
  // Never mount external URLs, click handlers or HTML from a preset.
  if (input.length > 4096 || input.split("<", 130).length >= 130) return input.slice(0, 4096);
  const str = input
    .replace(/\\n|\n|\{br\}/g, "<br>")
    .replace(/[&§]x((?:[&§][a-f0-9]){6})/gi, (_, n: string) => "<#" + n.replace(/[&§]/g, "") + ">")
    .replace(/[&§](#[a-f0-9]{6})/gi, "<$1>")
    .replace(/[&§]([a-f0-9klmnor])/gi, (_, key: string) => "<" + legacy.get(key.toLowerCase()) + ">");
  if (!str.includes("<")) return str;
  try {
    return serializer.serialize(mini.deserialize(str));
  } catch {
    return input;
  }
}

function body(node: Exclude<JsonComponent, string>) {
  if ("text" in node) return node.text;
  if ("translate" in node) return node.fallback ?? node.translate;
  if ("keybind" in node) return node.keybind;
  if ("selector" in node) return node.selector;
  return "";
}
function asText(node: JsonComponent): string {
  return typeof node === "string" ? node : body(node) + (node.extra?.map(asText).join("") ?? "");
}
export function plain(input: string) {
  return asText(parse(input));
}
function render(node: JsonComponent, i: number): ReactNode {
  if (typeof node === "string") return node;
  const color = node.color
    ? (palette.get(node.color) ?? (/^#[\da-f]{6}$/i.test(node.color) ? node.color : undefined))
    : undefined;
  const decorations = [node.underlined && "underline", node.strikethrough && "line-through"]
    .filter(Boolean)
    .join(" ");
  const style: CSSProperties = {
    color,
    textDecorationLine: decorations || undefined,
    fontStyle: node.italic ? "italic" : node.italic === false ? "normal" : undefined,
    fontWeight: node.bold ? 700 : node.bold === false ? 400 : undefined,
    letterSpacing: node.bold ? 1 : undefined,
  };
  return (
    <span key={i} style={style}>
      {body(node)}
      {node.extra?.map(render)}
    </span>
  );
}
export function Mini({ text }: { text: string }) {
  return useMemo(() => render(parse(text), 0), [text]);
}
