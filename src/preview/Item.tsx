import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import sheet from "../generated/items.json";
import atlas from "../generated/items.webp";
import { resolveIcon, type Layer, type PreviewItem } from "../pack/models";
import { spriteTransform } from "../pack/geometry";
import { usePack } from "../pack/PackContext";
import { materialKey } from "../templates";

const positions = new Map(sheet.names.map((name, index) => [name, index]));
export const materials = sheet.names.filter((n) => !n.startsWith("head_"));
const releases = new Map(Object.entries(sheet.since));
// The oldest Java Edition release with this item, unless every supported one has it.
export const releaseOf = (name: string) => releases.get(materialKey(name));
export function Item({
  name,
  size = 20,
  transform,
}: {
  name: string;
  size?: number;
  transform?: string;
}) {
  const index = positions.get(materialKey(name)) ?? positions.get("paper")!;
  const style: CSSProperties = {
    width: size,
    height: size,
    backgroundImage: "url(" + atlas + ")",
    backgroundRepeat: "no-repeat",
    backgroundPosition:
      -(index % sheet.columns) * size + "px " + -Math.floor(index / sheet.columns) * size + "px",
    backgroundSize: sheet.columns * size + "px " + sheet.rows * size + "px",
    display: "inline-block",
    verticalAlign: "middle",
    flex: "none",
    imageRendering: "pixelated",
    transform,
  };
  return <span style={style} aria-hidden="true" />;
}

// A row of identical filler panes needs just one decoded image. Release the URL
// when the last slot or picker thumbnail stops using it.
const urls = new WeakMap<Blob, { url: string; users: number }>();
function attach(img: HTMLImageElement, image: Blob) {
  const entry = urls.get(image) ?? { url: URL.createObjectURL(image), users: 0 };
  urls.set(image, entry);
  entry.users++;
  img.src = entry.url;
  return () => {
    img.removeAttribute("src");
    if (--entry.users === 0) {
      URL.revokeObjectURL(entry.url);
      urls.delete(image);
    }
  };
}

function Texture({
  layer,
  transform,
  fail,
}: {
  layer: Exclude<Layer, { kind: "atlas" }>;
  transform?: string;
  fail: () => void;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const { drawOnce } = usePack();
  const failed = useEffectEvent(fail);
  useLayoutEffect(() => {
    const img = ref.current;
    if (!img) return;
    if (layer.kind === "texture" && !layer.image.frame) return attach(img, layer.image.blob);
    let release: (() => void) | undefined;
    const unsubscribe = drawOnce(layer, (image) => {
      if (image) release = attach(img, image);
      else failed();
    });
    return () => {
      unsubscribe?.();
      release?.();
    };
  }, [layer, drawOnce]);
  return <img ref={ref} alt="" draggable={false} style={{ transform }} onError={fail} />;
}

export function ModelIcon({ item, size }: { item: PreviewItem; size: number }) {
  const { pack } = usePack();
  const { name, item_model, custom_model_data } = item;
  const { icon, token } = useMemo(
    () => ({ icon: resolveIcon(pack, { name, item_model, custom_model_data }), token: Symbol() }),
    [pack, name, item_model, custom_model_data],
  );
  const [failed, fail] = useState<symbol>();
  if (icon.kind === "fallback" || failed === token)
    return (
      <span title={icon.kind === "fallback" ? icon.reason : "Couldn’t read this texture."}>
        <Item name={name} size={size} />
      </span>
    );
  const [single] = icon.layers;
  if (icon.layers.length === 1 && single.kind === "atlas" && !single.gui)
    return <Item name={single.name} size={size} />;
  return (
    <span className="pack-icon" style={{ width: size, height: size }} aria-hidden="true">
      {icon.layers.map((layer, i) => {
        const transform =
          layer.kind !== "geometry" && layer.gui ? spriteTransform(layer.gui, size) : undefined;
        return layer.kind === "atlas" ? (
          <Item key={i} name={layer.name} size={size} transform={transform} />
        ) : (
          <Texture key={i} layer={layer} transform={transform} fail={() => fail(token)} />
        );
      })}
    </span>
  );
}

export function ItemStack({ amount = 1, ...item }: PreviewItem & { amount?: number }) {
  return (
    <span className="mc-stack">
      <ModelIcon item={item} size={16} />
      {amount > 99 ? (
        <span>× {amount}</span>
      ) : amount > 1 ? (
        <span className="mc-count">{amount}</span>
      ) : null}
    </span>
  );
}
