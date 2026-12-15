import { usePreviewSession } from "./Session";
import { GameControl } from "./GameControl";
import type { OfKind } from "../model";
import { materialKey, titleCase } from "../templates";
import {
  bag,
  hotbar,
  catalogs,
  players,
  isHand,
  itemSlots,
  playerSlots,
  confirmationSlots,
  type SlotData,
  type Slots,
  type PreviewDefaults,
} from "./sample";
import { ItemStack } from "./Item";
import { Mini, plain } from "./Text";
import type { SampleValue } from "./answers";

export type Answer = (value: SampleValue) => void;

function Slot({ item, x, y, click }: { item: SlotData; x: number; y: number; click?: () => void }) {
  const title = item.label ?? titleCase(materialKey(item.name));
  const quantity = item.amount && item.amount > 1 ? " × " + item.amount : "";
  const ratio = item.damage ? Math.max(0, 1 - item.damage / 1561) : 1;
  return (
    <GameControl
      tabIndex={click ? 0 : -1}
      aria-label={(plain(title) || "Spacer") + quantity}
      className={item.enchanted ? "mc-slot mc-enchanted" : "mc-slot"}
      style={{ left: x, top: y, cursor: click ? "pointer" : "default" }}
      onClick={click}
      tip={
        !item.hideTooltip && (title || item.lore) ? (
          <>
            <Mini text={title} />
            {item.lore && (
              <div>
                <Mini text={item.lore} />
              </div>
            )}
          </>
        ) : undefined
      }
    >
      <ItemStack {...item} />
      {!!item.damage && (
        <span className="mc-durability">
          <span
            style={{ width: Math.round(ratio * 13), background: "hsl(" + ratio * 120 + " 100% 50%)" }}
          />
        </span>
      )}
    </GameControl>
  );
}
export function PlayerInventory({ height, empty }: { height: number; empty: boolean }) {
  return (
    <>
      <div className="mc-title" style={{ left: 8, top: height - 94 }}>
        Inventory
      </div>
      {!empty &&
        Object.entries(bag).map(([i, item]) => (
          <Slot
            key={i}
            item={item}
            x={8 + 18 * (Number(i) % 9)}
            y={height - 82 + 18 * Math.floor(Number(i) / 9)}
          />
        ))}
      {!empty && hotbar.map((item, i) => <Slot key={i} item={item} x={8 + 18 * i} y={height - 24} />)}
    </>
  );
}

export function Anvil({
  p,
  answer,
  empty,
  resultItem = "paper",
}: {
  p: OfKind<"anvil">;
  answer: Answer;
  empty: boolean;
  resultItem?: string;
}) {
  const { sample, edit, defaults } = usePreviewSession();
  const input = sample.anvil ?? plain(p.prompt_text).slice(0, 50);
  const left = p.left_button,
    cancel = p.right_button;
  return (
    <div className="mc-window mc-anvil">
      <div className="mc-title" style={{ left: 60, top: 6 }}>
        <Mini text={p.title || p.prompt_text} />
      </div>
      <div className="mc-anvil-field">
        <input
          aria-label="Sample anvil answer"
          maxLength={50}
          value={input}
          onChange={(e) => edit({ anvil: e.target.value })}
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === "Enter") answer(input);
          }}
        />
      </div>
      <Slot
        x={27}
        y={47}
        item={{
          name: left.button_icon,
          item_model: left.item_model,
          custom_model_data: left.custom_model_data,
          label: p.prompt_text,
          lore: left.button_hover_text,
          damage: left.damage,
          ...defaults.anvil?.input,
        }}
      />
      {cancel.show && (
        <Slot
          x={76}
          y={47}
          item={{
            name: cancel.button_icon,
            item_model: cancel.item_model,
            custom_model_data: cancel.custom_model_data,
            label: cancel.button_text,
            lore: cancel.button_hover_text,
            damage: cancel.damage,
            ...defaults.anvil?.cancel,
          }}
          click={() => answer(null)}
        />
      )}
      <Slot
        x={134}
        y={47}
        item={{ name: resultItem, ...defaults.anvil?.result }}
        click={() => answer(input)}
      />
      <PlayerInventory height={166} empty={empty} />
    </div>
  );
}

type ChestType = OfKind<"item"> | OfKind<"player_ui"> | OfKind<"confirmation">;
export function chestRows(p: ChestType, defaults: PreviewDefaults) {
  if (p.type === "player_ui" && defaults.players) return defaults.players.rows;
  if (p.type === "confirmation") return 3;
  return p.type === "item" && isHand(p) ? 1 : 6;
}
function frame(
  p: ChestType,
  filter: string,
  page: number,
  defaults: PreviewDefaults,
): { title: string; slots: Slots } {
  switch (p.type) {
    case "item":
      return { title: p.prompt_text, slots: itemSlots(p, page, defaults.itemModels) };
    case "player_ui":
      return { title: p.prompt_text, slots: playerSlots(p, page, filter, defaults.players) };
    case "confirmation":
      return {
        title: p.title ?? "&8Confirm Action",
        slots: defaults.confirmation ?? confirmationSlots(p),
      };
  }
}
export function Chest({ p, answer, empty }: { p: ChestType; answer: Answer; empty: boolean }) {
  const { sample, edit, defaults } = usePreviewSession();
  const { search, filter = "", page = 0 } = sample;
  const { title, slots } = frame(p, filter, page, defaults);
  const pageSize =
    p.type === "item"
      ? (catalogs.get(p.category ?? "all")?.length ?? 0)
      : players.filter((n) => n.toLowerCase().includes(filter.toLowerCase())).length;
  const rows = chestRows(p, defaults),
    height = 114 + rows * 18;
  if (search)
    return (
      <Anvil
        empty={empty}
        answer={(term) => {
          edit({
            page: 0,
            filter: typeof term === "string" ? term : "",
            search: false,
            anvil: undefined,
          });
        }}
        resultItem={defaults.players?.result}
        p={
          defaults.players
            ? { ...defaults.players.search, prompt_text: filter || defaults.players.search.prompt_text }
            : {
                type: "anvil",
                id: "search",
                title: "&6&lPlayer Search",
                prompt_text: filter || "Enter Player Name",
                left_button: {
                  show: true,
                  button_text: "",
                  button_icon: "paper",
                  custom_model_data: 0,
                  button_hover_text: "",
                },
                right_button: {
                  show: true,
                  button_text: "Cancel",
                  button_icon: "barrier",
                  custom_model_data: 0,
                  button_hover_text: "",
                },
              }
        }
      />
    );
  function clicked(item: SlotData) {
    if (item.choice !== undefined) return () => answer(item.choice ?? "");
    if (item.action === "cancel")
      return () => answer(p.type === "confirmation" && p.value_mode ? "false" : null);
    if (item.action === "confirm")
      return () => answer(p.type === "confirmation" && p.value_mode ? "true" : "Confirmed");
    if (item.action === "search") return () => edit({ search: true });
    if (item.action === "prev") return () => edit({ page: Math.max(0, page - 1) });
    if (item.action === "next")
      return () => {
        if ((page + 1) * ((rows - 1) * 9) < pageSize) edit({ page: page + 1 });
      };
  }
  return (
    <div className="mc-window" style={{ height }}>
      <div className="mc-chest" style={{ height: height - 96 }} />
      <div className="mc-chest" style={{ height: 96, backgroundPositionY: -126 }} />
      <div className="mc-title" style={{ left: 8, top: 6 }}>
        <Mini text={title} />
      </div>
      {Object.entries(slots).map(
        ([index, item]) =>
          item && (
            <Slot
              key={index}
              item={item}
              x={8 + 18 * (Number(index) % 9)}
              y={18 + 18 * Math.floor(Number(index) / 9)}
              click={clicked(item)}
            />
          ),
      )}
      <PlayerInventory height={height} empty={empty} />
    </div>
  );
}
