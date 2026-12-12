import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type Point = { x: number; y: number; scale: number; bounds: DOMRect; trigger: HTMLButtonElement };
type Props = ComponentProps<"button"> & { tip?: ReactNode };

function position(button: HTMLButtonElement, x: number, y: number): Point | undefined {
  const viewport = button.closest<HTMLElement>(".mc-viewport");
  const game = button.closest<HTMLElement>(".minecraft");
  if (!viewport || !game) return;
  const scale = game.getBoundingClientRect().width / game.offsetWidth;
  return {
    x,
    y,
    scale,
    bounds: viewport.getBoundingClientRect(),
    trigger: button,
  };
}

// A portal keeps tooltip text out of the slot's crop and the dialog's scroll
// area. Match the current GUI scale and keep it inside the visible game area.
export function GameControl({ tip, children, onClick, ...props }: Props) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [point, move] = useState<Point>();
  const trigger = point?.trigger;
  useEffect(() => {
    if (!trigger) return;
    const controller = new AbortController();
    const { signal } = controller;
    const dismiss = () => move(undefined);
    window.addEventListener(
      "scroll",
      ({ target }) => {
        if (target instanceof Node && target.contains(trigger)) dismiss();
      },
      { capture: true, signal },
    );
    window.addEventListener("resize", dismiss, { signal });
    window.addEventListener(
      "keydown",
      ({ key }) => {
        if (key === "Escape") dismiss();
      },
      { signal },
    );
    return () => controller.abort();
  }, [trigger]);
  useLayoutEffect(() => {
    const tip = ref.current;
    if (!tip || !point) return;
    const { x, y, scale, bounds } = point;
    const anchor = point.trigger.getBoundingClientRect();
    const padding = 4 * scale;
    const gap = 12 * scale;
    const left = Math.max(0, bounds.left) + padding;
    const top = Math.max(0, bounds.top) + padding;
    const right = Math.min(window.innerWidth, bounds.right) - padding;
    const bottom = Math.min(window.innerHeight, bounds.bottom) - padding;
    tip.style.maxWidth = Math.max(right - left, 1) + "px";
    tip.style.maxHeight = Math.max(bottom - top, 1) + "px";
    const { width, height } = tip.getBoundingClientRect();
    const tx = Math.max(left, x + gap + width <= right ? x + gap : x - gap - width);
    let ty = Math.max(top, Math.min(y - gap, bottom - height));
    // A long tooltip can span the entire preview. Keep the hovered item visible.
    if (tx < anchor.right && tx + width > anchor.left) {
      const above = anchor.top - padding - height;
      const below = anchor.bottom + padding;
      if (above >= top) ty = above;
      else if (below + height <= bottom) ty = below;
    }
    tip.style.left = Math.round(tx) + "px";
    tip.style.top = Math.round(ty) + "px";
  }, [point]);

  return (
    <>
      <button
        type="button"
        {...props}
        aria-describedby={tip && point ? id : undefined}
        onPointerMove={(event) => {
          if (tip && event.pointerType === "mouse")
            move(position(event.currentTarget, event.clientX, event.clientY));
        }}
        onPointerLeave={() => move(undefined)}
        onBlur={() => move(undefined)}
        onFocus={(event) => {
          if (!tip || !event.currentTarget.matches(":focus-visible")) return;
          const r = event.currentTarget.getBoundingClientRect();
          move(position(event.currentTarget, r.right, r.top + r.height / 2));
        }}
        onClick={(event) => {
          move(undefined);
          onClick?.(event);
        }}
      >
        {children}
      </button>
      {tip &&
        point &&
        createPortal(
          <div
            id={id}
            ref={ref}
            role="tooltip"
            className="mc-item-tip"
            style={{ fontSize: Math.max(8, Math.round(point.scale * 8)) }}
          >
            {tip}
          </div>,
          document.body,
        )}
    </>
  );
}
