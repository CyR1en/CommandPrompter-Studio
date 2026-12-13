// A model face is a textured parallelogram in Minecraft's 16-unit item space.
type Point = [number, number, number];
type UV = [number, number, number, number];
type Plane = [Point, Point, Point];
export type Transform = { rotation: Point; scale: Point; translation: Point };
export type Face = { plane: Plane; texture: string; uv: UV; turns: number; shade: boolean };
export type Geometry = { faces: Face[]; gui?: Transform; images: Map<string, Blob> };

const zero: Point = [0, 0, 0];
const center: Point = [8, 8, 8];
const unit: Point = [1, 1, 1];
export const blockDisplay: Transform = {
  rotation: [30, 225, 0],
  scale: [0.625, 0.625, 0.625],
  translation: zero,
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function point(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}
function uvRect(value: unknown): value is UV {
  return Array.isArray(value) && value.length === 4 && value.every(Number.isFinite);
}
export function display(value: unknown): Transform | undefined {
  if (!record(value) || !record(value.gui)) return;
  const { rotation, scale, translation } = value.gui;
  return {
    rotation: point(rotation) ? rotation : zero,
    scale: point(scale) ? scale : unit,
    translation: point(translation) ? translation : zero,
  };
}

function transform(origin: Point, rotation: Point, scale: Point, target: Point) {
  const [x, y, z] = rotation.map((deg) => (deg * Math.PI) / 180);
  const cx = Math.cos(x),
    sx = Math.sin(x);
  const cy = Math.cos(y),
    sy = Math.sin(y);
  const cz = Math.cos(z),
    sz = Math.sin(z);
  return (p: Point): Point => {
    const a = (p[0] - origin[0]) * scale[0],
      b = (p[1] - origin[1]) * scale[1],
      c = (p[2] - origin[2]) * scale[2];
    const x1 = a * cz - b * sz,
      y1 = a * sz + b * cz;
    const x2 = x1 * cy + c * sy,
      z2 = c * cy - x1 * sy;
    return [x2 + target[0], y1 * cx - z2 * sx + target[1], y1 * sx + z2 * cx + target[2]];
  };
}

// Generated sprites lie in the XY plane. Project their two axes to CSS coordinates
// so every layer rotates and translates about the same inventory slot center.
export function spriteTransform(gui: Transform, size: number) {
  const project = transform(zero, gui.rotation, gui.scale, zero);
  const [a, b] = project([1, 0, 0]);
  const [c, d] = project([0, -1, 0]);
  const [x, y] = gui.translation;
  return "matrix(" + [a, -b, c, -d, (x * size) / 16, (-y * size) / 16].join(",") + ")";
}

function elementRotation(value: unknown) {
  if (!record(value) || !point(value.origin)) return (p: Point) => p;
  const { axis, angle, origin } = value;
  const rot: Point = [0, 0, 0],
    scale: Point = [1, 1, 1];
  if (typeof angle === "number" && Number.isFinite(angle)) {
    const i = axis === "x" ? 0 : axis === "y" ? 1 : 2;
    rot[i] = angle;
    if (value.rescale) {
      scale.fill(1 / Math.cos((angle * Math.PI) / 180));
      scale[i] = 1;
    }
  } else {
    for (const [i, degree] of [value.x, value.y, value.z].entries())
      if (typeof degree === "number" && Number.isFinite(degree)) rot[i] = degree;
  }
  return transform(origin, rot, scale, origin);
}

export function facesOf(elements: unknown): Face[] | undefined {
  if (!Array.isArray(elements) || !elements.length) return;
  if (elements.length > 512) return [];
  const faces: Face[] = [];
  for (const e of elements) {
    if (!record(e) || !point(e.from) || !point(e.to) || !record(e.faces)) return [];
    const [x, y, z] = e.from,
      [X, Y, Z] = e.to;
    const rotate = elementRotation(e.rotation);
    function face(raw: unknown, a: Point, b: Point, c: Point, uv: UV) {
      if (!record(raw) || typeof raw.texture !== "string" || raw.texture.length > 512) return;
      const turns = typeof raw.rotation === "number" ? raw.rotation / 90 : 0;
      faces.push({
        plane: [rotate(a), rotate(b), rotate(c)],
        texture: raw.texture,
        uv: uvRect(raw.uv) ? raw.uv : uv,
        turns,
        shade: e.shade !== false,
      });
    }
    face(e.faces.south, [x, Y, Z], [X, Y, Z], [x, y, Z], [x, 16 - Y, X, 16 - y]);
    face(e.faces.north, [X, Y, z], [x, Y, z], [X, y, z], [16 - X, 16 - Y, 16 - x, 16 - y]);
    face(e.faces.east, [X, Y, Z], [X, Y, z], [X, y, Z], [16 - Z, 16 - Y, 16 - z, 16 - y]);
    face(e.faces.west, [x, Y, z], [x, Y, Z], [x, y, z], [z, 16 - Y, Z, 16 - y]);
    face(e.faces.up, [x, Y, z], [X, Y, z], [x, Y, Z], [x, z, X, Z]);
    face(e.faces.down, [x, y, Z], [X, y, Z], [x, y, z], [x, 16 - Z, X, 16 - z]);
  }
  return faces;
}

const directions = ["up", "down", "north", "south", "east", "west"];
const cubeTextures = new Map([
  ["minecraft:block/cube", directions],
  ["minecraft:block/cube_all", directions.map(() => "all")],
  ["minecraft:block/cube_column", ["end", "end", "side", "side", "side", "side"]],
  ["minecraft:block/cube_bottom_top", ["top", "bottom", "side", "side", "side", "side"]],
]);
export function cubeFaces(parent: string) {
  const refs = cubeTextures.get(parent);
  if (!refs) return;
  const faces = Object.fromEntries(
    directions.map((side, index) => [side, { texture: "#" + refs[index] }]),
  );
  return facesOf([{ from: zero, to: [16, 16, 16], faces }]);
}

const size = 64;
type Pixels = Pick<ImageData, "width" | "height" | "data">;
export function rasterize(
  faces: Face[],
  gui: Transform | undefined,
  images: ReadonlyMap<string, Pixels>,
) {
  const target: Point = gui
    ? [8 + gui.translation[0], 8 + gui.translation[1], 8 + gui.translation[2]]
    : center;
  const rotate = transform(center, gui?.rotation ?? zero, gui?.scale ?? unit, target);
  const project = (point: Point): Point => {
    const [x, y, z] = rotate(point);
    return [(x * size) / 16, ((16 - y) * size) / 16, (z * size) / 16];
  };
  const output = new Uint8ClampedArray(size * size * 4);
  const depth = new Float32Array(size * size).fill(-Infinity);
  for (const face of faces) {
    const image = images.get(face.texture);
    if (!image) continue;
    const [[x, y, z], b, c] = face.plane.map(project);
    const dx = b[0] - x,
      dy = b[1] - y,
      dz = b[2] - z;
    const ex = c[0] - x,
      ey = c[1] - y,
      ez = c[2] - z;
    const det = dx * ey - ex * dy;
    if (!(det > 1e-6)) continue;
    const nx = dy * ez - dz * ey,
      ny = dz * ex - dx * ez;
    const light = face.shade ? Math.min(1, 0.8 + (0.2 * (det - nx - ny)) / Math.hypot(nx, ny, det)) : 1;
    const [u0, v0, u1, v1] = face.uv;
    const x0 = Math.max(0, Math.floor(x + Math.min(0, dx) + Math.min(0, ex)));
    const y0 = Math.max(0, Math.floor(y + Math.min(0, dy) + Math.min(0, ey)));
    const x1 = Math.min(size, x + Math.max(0, dx) + Math.max(0, ex));
    const y1 = Math.min(size, y + Math.max(0, dy) + Math.max(0, ey));
    for (let py = y0; py < y1; py++)
      for (let px = x0; px < x1; px++) {
        const ox = px + 0.5 - x,
          oy = py + 0.5 - y;
        let s = (ox * ey - oy * ex) / det,
          t = (oy * dx - ox * dy) / det;
        if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
        const d = z + s * dz + t * ez,
          i = py * size + px;
        if (depth[i] > d) continue;
        for (let turn = 0; turn < face.turns % 4; turn++) [s, t] = [t, 1 - s];
        const u = Math.floor(((u0 + s * (u1 - u0)) * image.width) / 16);
        const v = Math.floor(((v0 + t * (v1 - v0)) * image.height) / 16);
        const source =
          4 *
          ((((v % image.height) + image.height) % image.height) * image.width +
            (((u % image.width) + image.width) % image.width));
        if (!image.data[source + 3]) continue;
        depth[i] = d;
        for (let channel = 0; channel < 3; channel++)
          output[4 * i + channel] = image.data[source + channel] * light;
        output[4 * i + 3] = image.data[source + 3];
      }
  }
  return output;
}

async function draw(geometry: Geometry) {
  const images = new Map<string, ImageData>();
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No drawing context.");
  for (const [key, image] of geometry.images) {
    const texture = await createImageBitmap(image);
    try {
      const side = Math.min(256, texture.width, texture.height);
      canvas.width = canvas.height = side;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        texture,
        0,
        0,
        texture.width,
        Math.min(texture.width, texture.height),
        0,
        0,
        side,
        side,
      );
      images.set(key, ctx.getImageData(0, 0, side, side));
    } finally {
      texture.close();
    }
  }
  canvas.width = canvas.height = size;
  ctx.putImageData(new ImageData(rasterize(geometry.faces, geometry.gui, images), size, size), 0, 0);
  return canvas.convertToBlob();
}

// All slots using one model (e.g. a wall of filler panes) share the same render.
const cache = new WeakMap<object, Promise<Blob>>();
export function drawOnce(model: object, geometry: Geometry) {
  let result = cache.get(model);
  if (!result) {
    result = draw(geometry);
    cache.set(model, result);
  }
  return result;
}
