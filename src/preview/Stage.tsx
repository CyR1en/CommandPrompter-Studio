import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { PreviewDefaults } from "./sample";
import type { Preset } from "../model";
import type { Answer } from "./Inventory";
import { Chat, Sign } from "./ChatSign";
import { chestRows, Chest, Anvil } from "./Inventory";
import { Dialog } from "./Dialog";
import { usePreviewSession } from "./Session";
import { Mini } from "./Text";
import { isPrompt } from "../model";
import "./game.css";

const anvilHeight = 166;

function content(
  p: Preset,
  answer: Answer,
  empty: boolean,
  resultItem: string,
  defaults: PreviewDefaults,
): { view: ReactNode; w: number; h: number; fill?: "chat" | "dialog" } {
  switch (p.type) {
    case "anvil":
      return {
        view: <Anvil p={p} empty={empty} answer={answer} resultItem={resultItem} />,
        w: 176,
        h: anvilHeight,
      };
    case "sign":
      return { view: <Sign p={p} answer={answer} />, w: 200, h: 164 };
    case "dialog":
      return { view: <Dialog p={p} answer={answer} />, w: 420, h: 230, fill: "dialog" };
    case "confirmation":
      if (p.mode?.toLowerCase() === "dialog")
        return { view: <Dialog p={p} answer={answer} />, w: 420, h: 230, fill: "dialog" };
      if (p.mode?.toLowerCase() === "chat")
        return {
          view: <Chat p={p} answer={answer} empty={empty} />,
          w: 320,
          h: 180,
          fill: "chat",
        };
      return {
        view: <Chest p={p} empty={empty} answer={answer} />,
        w: 176,
        h: 114 + 18 * chestRows(p, defaults),
      };
    case "item":
    case "player_ui":
      return {
        view: <Chest p={p} empty={empty} answer={answer} />,
        w: 176,
        h: 114 + 18 * chestRows(p, defaults),
      };
    case "chat":
    case "approval_gate":
      return {
        view: <Chat p={p} answer={answer} empty={empty} />,
        w: 320,
        h: 180,
        fill: "chat",
      };
    case "post_command":
    case "conditional_post_command":
      return { view: null, w: 400, h: 180 };
  }
}
export type Scene = "alpine" | "plains" | "grid";
export type Settings = {
  scene: Scene;
  empty: boolean;
  resultItem: string;
  zoom: number;
  custom?: string;
};

export function Stage({
  p,
  settings,
  answer,
  reset,
  showTitle = false,
  children,
}: {
  p: Preset;
  settings: Settings;
  answer: Answer;
  reset: number;
  showTitle?: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      // Apply the new GUI scale before the browser paints the resized viewport.
      flushSync(() => setSize({ w: Math.floor(width), h: Math.floor(height) }));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const { sample, defaults } = usePreviewSession();
  const { view, w, h: height, fill } = content(p, answer, settings.empty, settings.resultItem, defaults);
  const h = sample.search ? anvilHeight : height;
  const { zoom, scene, custom } = settings;
  const title = showTitle && isPrompt(p) && p.title_display;
  // The viewport excludes the status row and toolbar, including safe-area padding.
  const scale = Math.max(0.5, Math.min((size.w - 36) / w, size.h / h));
  // On narrow screens keep 200px form fields readable. The footer buttons can share the width.
  const widthScale = fill === "dialog" ? Math.max(size.w / w, Math.min(1.5, size.w / 240)) : size.w / w;
  const base = fill
    ? Math.min(2.5, Math.max(1, Math.min(widthScale, size.h / h)))
    : scale < 2
      ? scale
      : Math.min(4, Math.floor(scale));
  // Keep the footer or chat input reachable when a result leaves very little vertical space.
  const requested = (base * zoom) / 100;
  const ratio = fill && size.h ? Math.min(requested, size.h / 88) : requested;
  // A zoom change can leave height container queries at the previous scale in Firefox.
  const compact = fill && size.h / ratio <= (fill === "chat" ? 154 : 135);
  const frame = fill || title ? { width: "100%", height: "100%" } : { width: w, height: h };
  const style = { ...frame, zoom: ratio, "--gui-width": size.w / ratio };
  return (
    <div
      className={
        "stage " +
        (fill === "chat" || title ? "clear-scene " : "") +
        (scene === "grid" && !custom ? "grid-scene" : "")
      }
    >
      <div
        className="wallpaper"
        style={{
          backgroundImage: custom
            ? "url(" + custom + ")"
            : scene === "grid"
              ? undefined
              : "url(/" + scene + ".webp)",
        }}
      />
      <div className="mc-viewport" ref={ref}>
        {size.w > 0 && size.h > 0 && (
          <div className={compact ? "minecraft compact" : "minecraft"} style={style} key={reset}>
            {title ? (
              <div className="mc-before-title">
                <Mini
                  text={
                    title.main ||
                    ("prompt_text" in p ? p.prompt_text : "title" in p ? p.title : "") ||
                    ""
                  }
                />
                {title.sub && (
                  <small>
                    <Mini text={title.sub} />
                  </small>
                )}
              </div>
            ) : (
              view
            )}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
