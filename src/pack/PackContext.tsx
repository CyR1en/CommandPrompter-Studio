import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ImportResult } from "./pack.worker";
import { maxPackBytes, type ResourcePack } from "./models";
import { createRenderer } from "./renderer";

type PackState = {
  pack?: ResourcePack & { name: string };
  loading: boolean;
  error: string;
  load: (file?: File) => void;
  drawOnce: ReturnType<typeof createRenderer>["drawOnce"];
};

const Context = createContext<PackState | null>(null);

export function usePack() {
  const state = useContext(Context);
  if (!state) throw new Error("Missing pack provider");
  return state;
}

// Packs belong to the tab, independently of the current library, connection and undo history.
export function PackProvider({ children }: { children: ReactNode }) {
  const [pack, setPack] = useState<PackState["pack"]>();
  const renderer = useMemo(createRenderer, [pack]);
  useEffect(() => renderer.stop, [renderer]);
  const [file, read] = useState<File>();
  const [error, report] = useState("");
  function load(next?: File) {
    report("");
    if (!next) setPack(undefined);
    if (next && next.size > maxPackBytes) {
      report("Choose a resource pack ZIP up to 128 MiB.");
      return;
    }
    read(next);
  }
  useEffect(() => {
    if (!file) return;
    function fail(message: string) {
      report(message);
      read(undefined);
    }
    let worker: Worker;
    try {
      worker = new Worker(new URL("./pack.worker.ts", import.meta.url), { type: "module" });
    } catch {
      fail("This browser couldn’t start the resource pack reader.");
      return;
    }
    const timeout = window.setTimeout(
      () => fail("This pack took too long to open. Try a smaller ZIP."),
      30000,
    );
    worker.onmessage = ({ data }: MessageEvent<ImportResult>) => {
      if ("error" in data) return fail(data.error);
      setPack({ ...data.pack, name: file.name });
      read(undefined);
    };
    worker.onmessageerror = worker.onerror = () =>
      fail("Couldn’t open this pack. Try a smaller Java resource pack ZIP.");
    worker.postMessage(file);
    return () => {
      clearTimeout(timeout);
      worker.terminate();
    };
  }, [file]);
  return (
    <Context value={{ pack, error, loading: !!file, load, drawOnce: renderer.drawOnce }}>
      {children}
    </Context>
  );
}
