import type { Geometry, TextureSource } from "./geometry";
import type { Layer, Model } from "./models";

type Key = Model | TextureSource;
type Subscriber = (image: Blob | null) => void;
type Job = { source: Geometry | TextureSource; subscribers: Set<Subscriber> };

// The ordered map doubles as a queue and an index of work shared by visible slots.
export function createRenderer() {
  const cache = new WeakMap<Key, Blob>();
  const queue = new Map<Key, Job>();
  let active: Job | undefined;
  let worker: Worker | undefined;
  let timer: number | undefined;

  function clearActive(terminate: boolean) {
    clearTimeout(timer);
    if (worker) {
      worker.onmessage = worker.onmessageerror = worker.onerror = null;
      if (terminate) {
        worker.terminate();
        worker = undefined;
      }
    }
    active = undefined;
  }

  function stop() {
    clearActive(true);
    queue.clear();
  }

  function next() {
    if (active) return;
    const entry = queue.entries().next().value;
    if (!entry) return;
    const [key, job] = entry;
    active = job;

    function finish(image: Blob | null, restart = false) {
      if (active !== job) return;
      clearActive(restart);
      queue.delete(key);
      if (image) cache.set(key, image);
      try {
        for (const notify of job.subscribers) notify(image);
      } finally {
        next();
      }
    }

    // Discard only the stalled worker. The remaining models haven't been sent yet.
    const fail = () => finish(null, true);
    try {
      worker ??= new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<Blob | null>) => finish(data);
      worker.onerror = worker.onmessageerror = fail;
      timer = window.setTimeout(fail, 30000);
      worker.postMessage(job.source);
    } catch {
      // A synchronous failure on every job mustn't recurse through the entire queue.
      queueMicrotask(fail);
    }
  }

  function drawOnce(layer: Exclude<Layer, { kind: "atlas" }>, notify: Subscriber) {
    const key = layer.kind === "geometry" ? layer.model : layer.image;
    const cached = cache.get(key);
    if (cached) {
      notify(cached);
      return;
    }
    let job = queue.get(key);
    if (!job) {
      const source = layer.kind === "geometry" ? layer.geometry : layer.image;
      job = { source, subscribers: new Set() };
      queue.set(key, job);
    }
    job.subscribers.add(notify);
    next();
    return () => {
      job.subscribers.delete(notify);
      if (job.subscribers.size || queue.get(key) !== job) return;
      if (job !== active) {
        queue.delete(key);
        return;
      }
      // React can remount a shared layer during the same commit. Cancel only
      // if no slot has reclaimed it by the end of layout effect cleanup.
      queueMicrotask(() => {
        if (active !== job || job.subscribers.size) return;
        clearActive(true);
        queue.delete(key);
        next();
      });
    };
  }
  return { drawOnce, stop };
}
