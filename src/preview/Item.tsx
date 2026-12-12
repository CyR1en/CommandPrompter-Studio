import type { CSSProperties } from "react";
import sheet from "../generated/items.json";
import { materialKey } from "../templates";

const positions = new Map(sheet.names.map((name, index) => [name, index]));
export const materials = sheet.names.filter((n) => !n.startsWith("head_"));
export function Item({ name, size = 20 }: { name: string; size?: number }) {
  const index = positions.get(materialKey(name)) ?? positions.get("paper")!;
  const style: CSSProperties = {
    width: size,
    height: size,
    backgroundImage: "url(/minecraft/items.webp)",
    backgroundRepeat: "no-repeat",
    backgroundPosition:
      -(index % sheet.columns) * size + "px " + -Math.floor(index / sheet.columns) * size + "px",
    backgroundSize: sheet.columns * size + "px " + sheet.rows * size + "px",
    display: "inline-block",
    verticalAlign: "middle",
    flex: "none",
    imageRendering: "pixelated",
  };
  return <span style={style} aria-hidden="true" />;
}

export function ItemStack({ name, amount = 1 }: { name: string; amount?: number }) {
  return (
    <span className="mc-stack">
      <Item name={name} size={16} />
      {amount > 99 ? (
        <span>× {amount}</span>
      ) : amount > 1 ? (
        <span className="mc-count">{amount}</span>
      ) : null}
    </span>
  );
}
