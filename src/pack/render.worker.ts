import { rasterize, size, type Geometry, type TextureSource } from "./geometry";

async function paint(ctx: OffscreenCanvasRenderingContext2D, image: TextureSource) {
  const bitmap = await createImageBitmap(image.blob);
  try {
    const { x, y, width, height } = image.frame ?? {
      x: 0,
      y: 0,
      width: bitmap.width,
      height: bitmap.height,
    };
    const scale = Math.min(1, 256 / width, 256 / height);
    const canvas = ctx.canvas;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
}

async function draw(source: Geometry | TextureSource) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No drawing context.");
  if ("blob" in source) {
    await paint(ctx, source);
  } else {
    const images = new Map<string, ImageData>();
    for (const [key, image] of source.images) {
      await paint(ctx, image);
      images.set(key, ctx.getImageData(0, 0, canvas.width, canvas.height));
    }
    canvas.width = canvas.height = size;
    const pixels = rasterize(source.faces, source.gui, images, source.light);
    ctx.putImageData(new ImageData(pixels, size, size), 0, 0);
  }
  return canvas.convertToBlob();
}

self.onmessage = async ({ data }: MessageEvent<Geometry | TextureSource>) => {
  try {
    self.postMessage(await draw(data));
  } catch {
    // A bad texture affects just this icon. Continue rendering other models.
    self.postMessage(null);
  }
};
