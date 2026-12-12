import { type Kind, type Library, type OfKind, type Preset, type NavButton, type Action } from "./model";

export const types = {
  anvil: { label: "Anvil", icon: "anvil", description: "Rename an item to enter text." },
  chat: { label: "Chat", icon: "writable_book", description: "Request a reply in the chat." },
  sign: { label: "Sign", icon: "oak_sign", description: "Collect up to four lines of text." },
  dialog: { label: "Dialog", icon: "book", description: "Build a form or a grid of actions." },
  player_ui: { label: "Player picker", icon: "head_steve", description: "Select from online players." },
  item: { label: "Item picker", icon: "diamond", description: "Select an item or browse a catalog." },
  confirmation: { label: "Confirmation", icon: "emerald", description: "Ask for a yes or no decision." },
  post_command: {
    label: "Post-command",
    icon: "command_block",
    description: "Run a command after the prompt.",
  },
  approval_gate: {
    label: "Approval gate",
    icon: "tripwire_hook",
    description: "Ask another player for approval.",
  },
  conditional_post_command: {
    label: "Conditional action",
    icon: "comparator",
    description: "Choose a command using a condition.",
  },
} satisfies Record<Kind, { label: string; icon: string; description: string }>;

export const kinds: Kind[] = ["anvil", "chat", "sign", "dialog", "player_ui", "item", "confirmation"];
export const actionKinds: Kind[] = ["post_command", "approval_gate", "conditional_post_command"];
export const defaultAction: Action = { execute_as: "player", command: "msg {player} Thanks!" };
export const navigation: Record<"next_button" | "previous_button" | "cancel_button", NavButton> = {
  previous_button: {
    show: true,
    slot: 2,
    button_text: "&7◀◀ Previous",
    button_icon: "FEATHER",
    button_hover_text: "Previous page",
    custom_model_data: 0,
  },
  cancel_button: {
    show: true,
    slot: 4,
    button_text: "&7Cancel ✘",
    button_icon: "BARRIER",
    button_hover_text: "Close",
    custom_model_data: 0,
  },
  next_button: {
    show: true,
    slot: 6,
    button_text: "Next ▶▶",
    button_icon: "FEATHER",
    button_hover_text: "Next page",
    custom_model_data: 0,
  },
};

// Editable starter presets. No server connection is required and no commands
// are executed by the studio.
export const templates: { [K in Kind]: OfKind<K> } = {
  anvil: {
    type: "anvil",
    id: "rename_item",
    title: "Rename Item",
    prompt_text: "Excalibur",
    sanitize: true,
    left_button: {
      show: true,
      button_icon: "DIAMOND_SWORD",
      button_text: "Excalibur",
      button_hover_text: "<gray>Type a new name above</gray>",
      custom_model_data: 0,
    },
    right_button: {
      show: true,
      button_icon: "BARRIER",
      button_text: "<red>Cancel</red>",
      button_hover_text: "<gray>Click to cancel</gray>",
      custom_model_data: 0,
    },
  },
  chat: {
    type: "chat",
    id: "enter_reason",
    prompt_text: "<yellow>Please enter a reason in chat.</yellow> ",
    sanitize: true,
    cancel: {
      send: true,
      clickable: true,
      message: "<red>[Cancel]</red>",
      hover_message: "Click to cancel",
    },
  },
  sign: {
    type: "sign",
    id: "set_home",
    prompt_text: "Name your home",
    sanitize: true,
    default_lines: ["", "^^^^^^^^^^^^", "Name your home", ""],
  },
  dialog: {
    type: "dialog",
    id: "create_warp",
    title: "<gold><bold>Create a warp</bold></gold>",
    sanitize: true,
    base: {
      body: [
        {
          type: "plain_message",
          content: "<gray>Give your destination a name and choose who can visit.</gray>",
        },
      ],
      inputs: [
        { input_type: "text", label: "Warp name", max_length: 32 },
        { input_type: "choice", label: "Access", constraints: ["Everyone", "Friends", "Private"] },
        { input_type: "number", label: "Entry fee", constraints: [0, 100, 5, 25] },
      ],
    },
    dialog_type: {
      type: "confirmation",
      confirm_action: { label: "<green>Create</green>" },
      cancel_action: { label: "<red>Cancel</red>" },
    },
  },
  player_ui: { type: "player_ui", id: "select_player", prompt_text: "Select a Player", sanitize: true },
  item: {
    type: "item",
    id: "choose_item",
    prompt_text: "Choose an Item",
    source: "catalog",
    output: "key",
    category: "all",
    sanitize: true,
  },
  confirmation: {
    type: "confirmation",
    id: "confirm_trade",
    title: "Confirm Trade",
    mode: "gui",
    prompt_text: "Do you want to accept this trade?",
    confirm_text: "<green>Accept</green>",
    cancel_text: "<red>Decline</red>",
    sanitize: true,
  },
  post_command: {
    type: "post_command",
    id: "send_message",
    command: "msg {player} Your request was received.",
    execution_policy: "on_complete",
    execute_as: "player",
    delay_ticks: 0,
  },
  approval_gate: {
    type: "approval_gate",
    id: "trade_request",
    message: "{player} wants to trade with you.",
    target: "{0}",
    timeout: 30,
    self_approval_policy: "require_confirm",
  },
  conditional_post_command: {
    type: "conditional_post_command",
    id: "check_amount",
    condition: "{0} >= 10",
    execution_policy: "on_complete",
    if_true: { ...defaultAction, command: "msg {player} Your amount is at least 10." },
  },
};
export function starter(): Library {
  return { entries: [...kinds, "post_command" as const].map((kind) => templates[kind]) };
}
export function uniqueId(id: string, entries: Preset[]) {
  const taken = new Set(entries.map((p) => p.id));
  if (!taken.has(id)) return id;
  let index = 2;
  while (taken.has(id.slice(0, 58) + "_" + index)) index++;
  return id.slice(0, 58) + "_" + index;
}
export function titleCase(id: string) {
  return id
    .replaceAll(/[_-]+/g, " ")
    .replace(/(^| )(\S)/gu, (_, space: string, c: string) => space + c.toUpperCase());
}
export function materialKey(name: string) {
  return name
    .toLowerCase()
    .replace(/^minecraft:/, "")
    .replaceAll(" ", "_");
}
