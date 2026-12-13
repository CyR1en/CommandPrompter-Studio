import type { Geometry, TextureSource } from "./geometry";
import type { Layer, Model } from "./models";

type Job = {
  source: Geometry | TextureSource;
  resolve: (image: Blob) => void;
  reject: (error: Error) => void;
};

// One worker per active pack. Send only the next model so a full picker never
// decodes all its textures simultaneously or copies all its faces in one tick.
export function createRenderer() {
  const cache = new WeakMap<Model | TextureSource, Promise<Blob>>();
  const queue: Job[] = [];
  let worker: Worker | undefined;
  let timer: number | undefined;

  function stop() {
    clearTimeout(timer);
    if (worker) {
      worker.onmessage = worker.onmessageerror = worker.onerror = null;
      worker.terminate();
      worker = undefined;
    }
    for (const job of queue) job.reject(new Error("Pack renderer stopped."));
    queue.length = 0;
  }

  function next() {
    if (!queue.length) return;
    try {
      if (!worker) {
        worker = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
        worker.onerror = worker.onmessageerror = stop;
        worker.onmessage = ({ data }: MessageEvent<Blob | null>) => {
          clearTimeout(timer);
          const job = queue.shift();
          if (!job) return;
          if (data) job.resolve(data);
          else job.reject(new Error("Couldn’t render this item."));
          next();
        };
      }
      timer = window.setTimeout(stop, 30000);
      worker.postMessage(queue[0].source);
    } catch {
      stop();
    }
  }

  function drawOnce(layer: Exclude<Layer, { kind: "atlas" }>) {
    const key = layer.kind === "geometry" ? layer.model : layer.image;
    const cached = cache.get(key);
    if (cached) return cached;
    const source = layer.kind === "geometry" ? layer.geometry : layer.image;
    const result = new Promise<Blob>((resolve, reject) => {
      queue.push({ source, resolve, reject });
      if (queue.length === 1) next();
    }).catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, result);
    return result;
  }
  return { drawOnce, stop };
}
