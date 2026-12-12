import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Preset } from "../model";
import type { Answer } from "./Inventory";
import { Chat, Sign } from "./ChatSign";
import { chestRows, Chest, Anvil } from "./Inventory";
import { Dialog } from "./Dialog";
import { Mini } from "./Text";
import { isPrompt } from "../model";
import "./game.css";

function content(
  p: Preset,
  answer: Answer,
  empty: boolean,
  resultItem: string,
): { view: ReactNode; w: number; h: number; fill?: boolean; clear?: boolean } {
  switch (p.type) {
    case "anvil":
      return {
        view: <Anvil p={p} empty={empty} answer={answer} resultItem={resultItem} />,
        w: 176,
        h: 166,
      };
    case "sign":
      return { view: <Sign p={p} answer={answer} />, w: 200, h: 164 };
    case "dialog":
      return { view: <Dialog p={p} answer={answer} />, w: 420, h: 230, fill: true };
    case "confirmation":
      if (p.mode?.toLowerCase() === "dialog")
        return { view: <Dialog p={p} answer={answer} />, w: 420, h: 230, fill: true };
      if (p.mode?.toLowerCase() === "chat")
        return {
          view: <Chat p={p} answer={answer} empty={empty} />,
          w: 320,
          h: 180,
          fill: true,
          clear: true,
        };
      return { view: <Chest p={p} empty={empty} answer={answer} />, w: 176, h: 114 + 18 * chestRows(p) };
    case "item":
    case "player_ui":
      return { view: <Chest p={p} empty={empty} answer={answer} />, w: 176, h: 114 + 18 * chestRows(p) };
    case "chat":
    case "approval_gate":
      return {
        view: <Chat p={p} answer={answer} empty={empty} />,
        w: 320,
        h: 180,
        fill: true,
        clear: true,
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
  const { view, w, h, fill, clear } = content(p, answer, settings.empty, settings.resultItem);
  const { zoom, scene, custom } = settings;
  const title = showTitle && isPrompt(p) && p.title_display;
  // The viewport excludes the status row and toolbar, including safe-area padding.
  const scale = Math.max(0.5, Math.min((size.w - 36) / w, size.h / h));
  const base = fill
    ? Math.min(2.5, Math.max(1, Math.min(size.w / w, size.h / h)))
    : scale < 2
      ? scale
      : Math.min(4, Math.floor(scale));
  const ratio = (base * zoom) / 100;
  const frame = fill || title ? { width: "100%", height: "100%" } : { width: w, height: h };
  const style = { ...frame, zoom: ratio, "--gui-width": size.w / ratio };
  const key = reset + JSON.stringify(p) + settings.resultItem;
  return (
    <div
      className={
        "stage " +
        (clear || title ? "clear-scene " : "") +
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
          <div className="minecraft" style={style} key={key}>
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
