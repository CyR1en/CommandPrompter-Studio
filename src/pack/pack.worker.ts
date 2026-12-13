import { readPack } from "./readPack";
import type { ResourcePack } from "./models";

export type ImportResult = { pack: ResourcePack } | { error: string };

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const pack = readPack(new Uint8Array(await data.arrayBuffer()));
    self.postMessage({ pack } satisfies ImportResult);
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : "Couldn’t open this resource pack.",
    } satisfies ImportResult);
  }
};
