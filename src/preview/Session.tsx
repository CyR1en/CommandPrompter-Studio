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
    // A library refresh can rebuild the same preset with a different property order.
    if (previous.current.reset !== reset || !equal(previous.current.preset, preset)) set(undefined);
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
