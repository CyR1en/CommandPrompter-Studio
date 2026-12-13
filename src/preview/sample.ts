import type { OfKind } from "../model";
import catalog from "../generated/catalog.json";
import { materialKey, navigation } from "../templates";

export const players = ["Steve", "Alex", "Ari", "Efe", "Kai", "Makena", "Noor", "Sunny", "Zuri"];
export const hotbar: SlotData[] = [
  { name: "diamond_pickaxe" },
  { name: "diamond_axe" },
  { name: "bow" },
  { name: "water_bucket" },
  { name: "oak_planks", amount: 48 },
  { name: "torch", amount: 32 },
  { name: "ender_pearl", amount: 8 },
  { name: "cooked_beef", amount: 16 },
  { name: "golden_apple", amount: 3 },
];
export const bag: Record<number, SlotData> = {
  0: { name: "iron_ingot", amount: 12 },
  1: { name: "diamond", amount: 5 },
  2: { name: "emerald", amount: 3 },
  6: { name: "compass" },
  7: { name: "book" },
  8: { name: "experience_bottle", amount: 4 },
  9: { name: "oak_log", amount: 24 },
  10: { name: "cobblestone", amount: 64 },
  16: { name: "bread", amount: 6 },
  17: { name: "apple", amount: 3 },
  25: { name: "arrow", amount: 32 },
  26: { name: "feather", amount: 7 },
};
export type SlotData = {
  name: string;
  amount?: number;
  label?: string;
  lore?: string;
  damage?: number;
  hideTooltip?: boolean;
  enchanted?: boolean;
  choice?: string;
  action?: "cancel" | "prev" | "next" | "search" | "confirm";
};
export type Slots = Partial<Record<number, SlotData>>;
export type PlayerLayout = {
  rows: number;
  controls: Slots;
  nameFormat: string;
  sorted: boolean;
  emptyMessage: string;
  search: OfKind<"anvil">;
  result: string;
};
export type PreviewDefaults = {
  prefix?: string;
  cancelKeyword?: string;
  maxAnswerLength?: number;
  sign?: { wood: string; position: string };
  players?: PlayerLayout;
  confirmation?: Slots;
  anvil?: { input: Partial<SlotData>; cancel: Partial<SlotData>; result: Partial<SlotData> };
};
export const filler: SlotData = { name: "gray_stained_glass_pane", label: "" };
const cancel: SlotData = { name: "barrier", label: "<red>Cancel", action: "cancel" };
export const catalogs = new Map<string, string[]>(Object.entries(catalog));

export function playerSlots(
  p: OfKind<"player_ui">,
  page: number,
  filter: string,
  layout?: PlayerLayout,
) {
  const slots: Slots = {};
  const targets = players.filter((n) => n.toLowerCase().includes(filter.toLowerCase()));
  const limit = ((layout?.rows ?? 6) - 1) * 9;
  if (layout?.sorted) targets.sort();
  if (!targets.length && layout)
    slots[Math.floor(limit / 2)] = { name: "gray_dye", label: layout.emptyMessage };
  targets.slice(page * limit, page * limit + limit).forEach(
    (name, i) =>
      (slots[i] = {
        name: "head_" + name.toLowerCase(),
        label: layout ? layout.nameFormat.replaceAll("%s", name) : "<gold>" + name,
        choice: name,
      }),
  );
  if (layout) {
    for (const [key, item] of Object.entries(layout.controls)) {
      if (item?.action === "prev" && p.previous_button !== undefined) continue;
      if (item?.action === "next" && p.next_button !== undefined) continue;
      if (item?.action === "cancel" && p.cancel_button !== undefined) continue;
      slots[Number(key)] = item;
    }
  } else slots[53] = { name: "name_tag", label: "&6Search ⌕", action: "search" };
  for (const key of ["previous_button", "next_button", "cancel_button"] as const) {
    const b = navigation[key];
    if (!layout && p[key] === undefined)
      slots[limit + b.slot] = {
        name: b.button_icon,
        label: b.button_text,
        action: key === "cancel_button" ? "cancel" : key === "previous_button" ? "prev" : "next",
      };
  }
  for (const key of ["previous_button", "next_button", "cancel_button"] as const) {
    const b = p[key];
    if (b?.show)
      slots[limit + b.slot] = {
        name: b.button_icon,
        label: b.button_text,
        lore: b.button_hover_text,
        action: key === "cancel_button" ? "cancel" : key === "previous_button" ? "prev" : "next",
      };
  }
  return slots;
}
export function confirmationSlots(p: OfKind<"confirmation">) {
  const slots: Slots = {};
  for (let i = 0; i < 27; i++) slots[i] = filler;
  slots[11] = { name: "lime_concrete", label: p.confirm_text ?? "&aConfirm", action: "confirm" };
  slots[13] = { name: "paper", label: "&eInformation", lore: p.prompt_text };
  slots[15] = { name: "red_concrete", label: p.cancel_text ?? "&cCancel", action: "cancel" };
  return slots;
}

export function isHand(p: OfKind<"item">) {
  return ["hand", "mainhand"].includes(p.source?.toLowerCase() ?? "");
}
export function itemSlots(p: OfKind<"item">, page: number) {
  const slots: Slots = {};
  const source = p.source?.toLowerCase();
  function selectable(item: SlotData, slot: number) {
    const name = materialKey(item.name);
    const choice = {
      key: "minecraft:" + name,
      amount: String(item.amount ?? 1),
      slot: String(slot),
      material: name.toUpperCase(),
    }[p.output?.toLowerCase() ?? "key"];
    return { ...item, choice };
  }
  if (isHand(p)) {
    for (let i = 0; i < 8; i++) slots[i] = filler;
    slots[4] = selectable(hotbar[0], 0);
    slots[8] = cancel;
  } else if (source === "catalog") {
    const list = catalogs.get(p.category ?? "all") ?? [];
    list.slice(page * 45, page * 45 + 45).forEach((name, i) => (slots[i] = selectable({ name }, i)));
    if (!list.length) slots[22] = { name: "gray_dye", label: "<gray>No items available" };
    for (let i = 45; i < 54; i++) slots[i] = filler;
    slots[45] = { name: "arrow", label: "<yellow>Previous Page", action: "prev" };
    slots[52] = { name: "arrow", label: "<yellow>Next Page", action: "next" };
    slots[49] = list.length
      ? {
          name: "paper",
          label: "<aqua>Page " + (page + 1) + " of " + Math.ceil(list.length / 45),
          lore: "<gray>" + list.length + " items",
        }
      : { name: "paper", label: "<gray>No items" };
    slots[53] = cancel;
  } else {
    // Armor mode shows the same snapshot. Only the offhand and armor respond.
    for (const [i, slot] of Object.entries(bag))
      slots[Number(i)] = source === "armor" ? slot : selectable(slot, Number(i) + 9);
    hotbar.forEach((slot, i) => (slots[i + 27] = source === "armor" ? slot : selectable(slot, i)));
    for (let i = 36; i <= 52; i++) slots[i] = filler;
    ["shield", "diamond_boots", "diamond_leggings", "diamond_chestplate", "diamond_helmet"].forEach(
      (name, i) => {
        slots[45 + i] = selectable({ name }, i === 0 ? 40 : i + 35);
      },
    );
    slots[50] = { name: "paper", label: "<yellow>Information", lore: p.prompt_text };
    slots[53] = cancel;
  }
  return slots;
}
