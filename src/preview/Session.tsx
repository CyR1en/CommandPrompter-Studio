import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { equal } from "../live/changes";
import type { Preset } from "../model";

type Sample = {
  message?: string;
  lines?: string[];
  anvil?: string;
  fields?: Record<number, string>;
  search?: boolean;
  filter?: string;
  page?: number;
};

const Session = createContext<{ sample: Sample; edit: (patch: Sample) => void } | null>(null);

// Keep sample input above the switch between the inline scene and the full-screen dialog.
export function PreviewSession({
  children,
  preset,
  reset,
  onEdit,
}: {
  children: ReactNode;
  preset: Preset;
  reset: number;
  onEdit: () => void;
}) {
  const [sample, set] = useState<Sample>();
  const previous = useRef({ preset, reset });
  useLayoutEffect(() => {
    // Renaming the selected entry leaves its preview unchanged.
    const before = previous.current.preset;
    const renamed = before.id === preset.id ? before : { ...before, id: preset.id };
    if (previous.current.reset !== reset || !equal(renamed, preset)) set(undefined);
    previous.current = { preset, reset };
  }, [preset, reset]);
  function edit(patch: Sample) {
    onEdit();
    set((current) => ({ ...current, ...patch }));
  }
  return <Session value={{ sample: sample ?? {}, edit }}>{children}</Session>;
}

export function usePreviewSession() {
  const session = useContext(Session);
  if (!session) throw new Error("Missing preview session");
  return session;
}
