import type { OfKind, Prompt } from "../model";
import {
  filler,
  type ItemModels,
  type PlayerLayout,
  type PreviewDefaults,
  type Slots,
} from "../preview/sample";
import type { LocalSettings } from "../preview/Session";
import { materialKey, templates } from "../templates";
import { names } from "./document";
import { checked, promptTokens, signs, type Config } from "./validation";

export function modelSettings({ get }: Config, path: string) {
  const search = path.startsWith("PlayerUI.Search.");
  const prefix = path + (path === "PlayerUI.Skull" ? "-" : ".");
  return {
    item_model: get(prefix + (search ? "ItemModel" : "Item-Model")) || undefined,
    custom_model_data: Number(get(prefix + (search ? "CustomModelData" : "Custom-Model-Data"))) || 0,
  };
}

function anvil(config: Config, search: boolean): OfKind<"anvil"> {
  const { get } = config;
  const root = search ? "PlayerUI.Search." : "AnvilGUI.";
  const left = root + (search ? "AnvilItem." : "Item.");
  const right = root + "CancelItem.";
  const message = search ? get(left + "Text") : get("AnvilGUI.Prompt-Message");
  const text = message && (search || message !== "BLANK") ? message : "Enter a name";
  return {
    ...templates.anvil,
    title: search
      ? get(left + "Title")
      : checked(get("AnvilGUI.Enable-Title"))
        ? get("AnvilGUI.Custom-Title") || "Rename Item"
        : "Repair & Name",
    prompt_text: text,
    left_button: {
      show: true,
      button_icon: get(left + "Material"),
      button_text: text,
      ...modelSettings(config, root + (search ? "AnvilItem" : "Item")),
      button_hover_text: search ? "" : get(left + "HoverText"),
      damage: search ? 0 : Number(get(left + "Damage")) || 0,
    },
    right_button: {
      show: search || checked(get("AnvilGUI.Enable-Cancel-Item")),
      button_icon: get(right + "Material"),
      button_text: get(right + "Text"),
      button_hover_text: get(right + "HoverText"),
      ...modelSettings(config, root + "CancelItem"),
    },
  };
}

function players(config: Config): PlayerLayout {
  const { get } = config;
  const size = Number(get("PlayerUI.Size"));
  const rows = [18, 27, 36, 45, 54].includes(size) ? size / 9 : 6;
  const controls: Slots = {};
  const buttons = { Previous: "prev", Next: "next", Search: "search", Cancel: "cancel" } as const;
  for (const [key, action] of Object.entries(buttons)) {
    const prefix = "PlayerUI." + key + ".";
    const column = Number(get(prefix + "Column"));
    if (column >= 1 && column <= 9)
      controls[(rows - 1) * 9 + column - 1] = {
        name: get(prefix + "Item"),
        ...modelSettings(config, "PlayerUI." + key),
        label: get(prefix + "Text"),
        action,
      };
  }
  return {
    rows,
    controls,
    nameFormat: get("PlayerUI.Skull-Name-Format"),
    head: modelSettings(config, "PlayerUI.Skull"),
    emptyModel: get("PlayerUI.Empty-Item-Model"),
    sorted: checked(get("PlayerUI.Sorted")),
    emptyMessage: get("PlayerUI.Empty-Message"),
    search: anvil(config, true),
    result: get("PlayerUI.Search.ResultItem.Material"),
  };
}

function itemModels({ get }: Config): ItemModels {
  const model = (key: string) => get("ItemUI." + key + ".Item-Model");
  return {
    cancel: model("Cancel"),
    previous: model("Previous"),
    next: model("Next"),
    info: model("Info"),
    page: model("Page-Info"),
    filler: model("Filler"),
    empty: model("Empty"),
  };
}

function confirmation(config: Config, preset?: OfKind<"confirmation">): Slots {
  const slots: Slots = {};
  const pane = { ...filler, item_model: config.get("ConfirmationUI.GUI.Filler-Item.Item-Model") };
  for (let i = 0; i < 27; i++) slots[i] = pane;
  for (const name of ["Confirm", "Cancel", "Info"]) {
    const prefix = "ConfirmationUI.GUI." + name + "-Item.";
    const index = Number(config.get(prefix + "Slot"));
    const override =
      name === "Confirm" ? preset?.confirm_text : name === "Cancel" ? preset?.cancel_text : undefined;
    if (index >= 0 && index <= 26)
      slots[index] = {
        name: config.get(prefix + "Material"),
        item_model: config.get(prefix + "Item-Model"),
        label: override ?? config.get(prefix + "Name"),
        action: name === "Confirm" ? "confirm" : name === "Cancel" ? "cancel" : undefined,
        lore: name === "Info" ? (preset ?? templates.confirmation).prompt_text : undefined,
      };
  }
  return slots;
}

function dialog(config: Config): OfKind<"dialog"> {
  const { get } = config;
  const text = "DialogUI.Defaults.Text.";
  const number = "DialogUI.Defaults.Number.";
  const options = get("DialogUI.Defaults.Choice.Default-Options")
    .split(",")
    .map((option) => option.trim())
    .filter(Boolean);
  return {
    ...templates.dialog,
    title: get("DialogUI.Title"),
    base: {
      inputs: [
        {
          input_type: "text",
          label: "Warp name",
          max_length: Number(get(text + "MaxLength")) || 256,
          width: Number(get(text + "Width")) || 200,
          max_lines: checked(get(text + "Multiline")) ? Number(get(text + "MultilineMaxLines")) || 1 : 1,
        },
        {
          input_type: "choice",
          label: "Access",
          constraints: options.length ? options : ["Everyone", "Friends", "Private"],
        },
        {
          input_type: "number",
          label: "Entry fee",
          constraints: ["Min", "Max", "Step"].map((key) => Number(get(number + key))),
        },
      ],
    },
    dialog_type: {
      type: "confirmation",
      confirm_action: {
        label: get("DialogUI.Confirm-Button.Label"),
        tooltip: get("DialogUI.Confirm-Button.Tooltip"),
      },
      cancel_action: {
        label: get("DialogUI.Cancel-Button.Label"),
        tooltip: get("DialogUI.Cancel-Button.Tooltip"),
      },
    },
  };
}

function common(general: Config): PreviewDefaults {
  return {
    prefix: general.get("Prompt-Prefix"),
    cancelKeyword: general.get("Cancel-Keyword"),
    maxAnswerLength: Number(general.get("Max-Answer-Length")) || 256,
  };
}

function signLayout({ get }: Config) {
  const sign = materialKey(get("SignUI.Material")).replace("_wall_", "_");
  return {
    position: get("SignUI.Input-Field-Location").toLowerCase(),
    wood: signs.includes(sign) ? sign.replace(/(?:_hanging)?_sign$/, "") : "oak",
  };
}

function anvilAppearance(config: Config, search: boolean) {
  const { get } = config;
  const root = search ? "PlayerUI.Search." : "AnvilGUI.";
  function appearance(key: string) {
    return {
      hideTooltip: checked(get(root + key + ".HideTooltips")),
      enchanted: checked(get(root + key + ".Enchanted")),
    };
  }
  return {
    input: appearance(search ? "AnvilItem" : "Item"),
    cancel: appearance("CancelItem"),
    result: { ...appearance("ResultItem"), ...modelSettings(config, root + "ResultItem") },
  };
}

// Match the plugin's precedence: explicit preset values win. This projection is
// used only for the scene and tag copy actions, never for the exported JSON.
export function localSettings(general: Config, prompts: Config): LocalSettings | undefined {
  const useGeneral = !general.issues.length && general.custom.size > 0;
  const usePrompts = !prompts.issues.length && prompts.custom.size > 0;
  if (!useGeneral && !usePrompts) return;
  const { get } = prompts;
  return {
    delimiters: useGeneral ? promptTokens(general.get) : undefined,
    validators: !prompts.issues.length
      ? names(prompts.doc, "Input-Validation").map((name) => get(["Input-Validation", name, "Alias"]))
      : undefined,
    resultItem: usePrompts ? get("AnvilGUI.ResultItem.Material") : undefined,
    preview(p) {
      const defaults = useGeneral ? common(general) : {};
      let prompt = p;
      if (usePrompts) {
        switch (p.type) {
          case "anvil":
            defaults.anvil = anvilAppearance(prompts, false);
            break;
          case "chat":
            prompt = {
              ...p,
              cancel: {
                ...p.cancel,
                message: p.cancel.message.trim() ? p.cancel.message : get("TextPrompt.Cancel-Message"),
                hover_message: p.cancel.hover_message.trim()
                  ? p.cancel.hover_message
                  : get("TextPrompt.Cancel-Hover-Message"),
              },
            };
            break;
          case "sign":
            defaults.sign = signLayout(prompts);
            break;
          case "player_ui":
            defaults.players = players(prompts);
            defaults.anvil = anvilAppearance(prompts, true);
            break;
          case "item":
            defaults.itemModels = itemModels(prompts);
            break;
          case "confirmation":
            defaults.confirmation = confirmation(prompts, p);
            prompt = {
              ...p,
              mode: p.mode ?? get("ConfirmationUI.Default-Mode"),
              title: p.title ?? get("ConfirmationUI.GUI.Title"),
              confirm_text: p.confirm_text ?? get("ConfirmationUI.Default-Confirm-Label"),
              cancel_text: p.cancel_text ?? get("ConfirmationUI.Default-Cancel-Label"),
            };
            break;
        }
      }
      return { prompt, defaults };
    },
  };
}

export type Example = { prompt: Prompt; defaults: PreviewDefaults; result: string; title: string };

export function example(section: string, general: Config, prompts: Config): Example | undefined {
  const { get } = prompts;
  const defaults = common(general);
  const search = section === "search" || section === "players";
  const result = get((search ? "PlayerUI.Search." : "AnvilGUI.") + "ResultItem.Material");
  defaults.anvil = anvilAppearance(prompts, search);
  const sample = (prompt: Prompt, title: string) => ({ prompt, defaults, title, result });
  switch (section) {
    case "general":
    case "chat":
      return sample(
        {
          ...templates.chat,
          prompt_text: "Enter a name. ",
          cancel: {
            send: checked(get("TextPrompt.Clickable-Cancel")),
            clickable: true,
            hover_message: get("TextPrompt.Cancel-Hover-Message"),
            message: get("TextPrompt.Cancel-Message"),
          },
        },
        "Chat preview",
      );
    case "anvil":
    case "search":
      return sample(anvil(prompts, search), search ? "Search preview" : "Anvil preview");
    case "sign":
      defaults.sign = signLayout(prompts);
      return sample({ ...templates.sign, default_lines: undefined }, "Sign preview");
    case "dialog":
      return sample(dialog(prompts), "Dialog preview");
    case "players":
      defaults.players = players(prompts);
      return sample(
        { ...templates.player_ui, prompt_text: get("PlayerUI.Custom-Title") || "Select a Player" },
        "Player preview",
      );
    case "confirmation":
      defaults.confirmation = confirmation(prompts);
      return sample(
        {
          ...templates.confirmation,
          mode: get("ConfirmationUI.Default-Mode"),
          title: get("ConfirmationUI.GUI.Title"),
          confirm_text: get("ConfirmationUI.Default-Confirm-Label"),
          cancel_text: get("ConfirmationUI.Default-Cancel-Label"),
        },
        "Confirmation preview",
      );
    case "items":
      defaults.itemModels = itemModels(prompts);
      return sample(templates.item, "Item preview");
    default:
      return undefined;
  }
}
