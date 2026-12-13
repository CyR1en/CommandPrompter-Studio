import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { equal } from "../live/changes";
import type { PreviewDefaults } from "./sample";
import type { Preset } from "../model";

// Only the local library consumes configuration previews. The server protocol
// has no way to tell us which YAML settings apply to a paired library.
export type LocalSettings = {
  delimiters?: [string, string];
  validators?: string[];
  resultItem?: string;
  preview: (p: Preset) => { prompt: Preset; defaults: PreviewDefaults };
};
// null means stored settings are still loading. undefined means use built-in defaults.
export const LocalPreview = createContext<LocalSettings | null | undefined>(undefined);

type Sample = {
  message?: string;
  lines?: string[];
  anvil?: string;
  fields?: Record<number, string>;
  search?: boolean;
  filter?: string;
  page?: number;
};

const Session = createContext<{
  defaults: PreviewDefaults;
  sample: Sample;
  edit: (patch: Sample) => void;
} | null>(null);

// Keep sample input above the switch between the inline scene and the full-screen dialog.
export function PreviewSession({
  children,
  preset,
  reset,
  onEdit,
  defaults = {},
}: {
  children: ReactNode;
  preset: Preset;
  reset: number;
  onEdit: () => void;
  defaults?: PreviewDefaults;
}) {
  const [sample, set] = useState<Sample>();
  const position = defaults.sign?.position;
  const previous = useRef({ preset, reset, position });
  useLayoutEffect(() => {
    // Renaming the selected entry leaves its preview unchanged.
    const before = previous.current.preset;
    const renamed = before.id === preset.id ? before : { ...before, id: preset.id };
    if (
      previous.current.reset !== reset ||
      previous.current.position !== position ||
      !equal(renamed, preset)
    )
      set(undefined);
    previous.current = { preset, reset, position };
  }, [preset, reset, position]);
  function edit(patch: Sample) {
    onEdit();
    set((current) => ({ ...current, ...patch }));
  }
  return <Session value={{ defaults, sample: sample ?? {}, edit }}>{children}</Session>;
}

export function usePreviewSession() {
  const session = useContext(Session);
  if (!session) throw new Error("Missing preview session");
  return session;
}
