// A model face is a textured parallelogram in Minecraft's 16-unit item space.
type Point = [number, number, number];
type UV = [number, number, number, number];
type Plane = [Point, Point, Point];
export type Transform = { rotation: Point; scale: Point; translation: Point };
export type Face = {
  plane: Plane;
  normal: Point;
  texture: string;
  uv: UV;
  turns: number;
  shade: boolean;
  tint?: number;
};
// A model's gui_light. Flat items face the lights, blocks are lit from above and the left.
export type GuiLight = "front" | "side";
export type TextureSource = {
  blob: Blob;
  frame?: { x: number; y: number; width: number; height: number };
};
export type Geometry = {
  faces: Face[];
  gui?: Transform;
  light?: GuiLight;
  images: Map<string, TextureSource>;
};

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

// Where an animated texture's first frame sits in its sheet. A still image has none.
export function firstFrame(metadata: unknown, sheetWidth: number, sheetHeight: number) {
  if (!record(metadata) || !record(metadata.animation)) return;
  const { width, height, frames } = metadata.animation;
  const side = Math.min(sheetWidth, sheetHeight);
  const w = width ?? (height === undefined ? side : sheetWidth);
  const h = height ?? (width === undefined ? side : sheetHeight);
  if (
    typeof w !== "number" ||
    !Number.isInteger(w) ||
    w <= 0 ||
    sheetWidth % w ||
    typeof h !== "number" ||
    !Number.isInteger(h) ||
    h <= 0 ||
    sheetHeight % h
  )
    return;
  const columns = sheetWidth / w;
  const first: unknown = Array.isArray(frames) ? frames[0] : undefined;
  const index = record(first) ? first.index : (first ?? 0);
  if (
    typeof index !== "number" ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= columns * (sheetHeight / h)
  )
    return;
  return { x: (index % columns) * w, y: Math.floor(index / columns) * h, width: w, height: h };
}

export function transform(origin: Point, rotation: Point, scale: Point, target: Point) {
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

// The client lights a rotated face as if it pointed along the closest axis. A face turned
// by 45 degrees is equally close to two, and takes the first of them.
const axes: Point[] = [
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
];
function dot(a: Point, b: Point) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function facing([a, b, c]: Plane) {
  const [x, y, z] = [0, 1, 2].map((i) => b[i] - a[i]);
  const [X, Y, Z] = [0, 1, 2].map((i) => c[i] - a[i]);
  const outward: Point = [z * Y - y * Z, x * Z - z * X, y * X - x * Y];
  const tie = 1e-6 * Math.hypot(...outward);
  return axes.reduce((best, axis) => (dot(axis, outward) > dot(best, outward) + tie ? axis : best));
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
      const plane: Plane = [rotate(a), rotate(b), rotate(c)];
      faces.push({
        plane,
        normal: facing(plane),
        texture: raw.texture,
        uv: uvRect(raw.uv) ? raw.uv : uv,
        turns,
        shade: e.shade !== false,
        ...(typeof raw.tintindex === "number" ? { tint: raw.tintindex } : {}),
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

export const size = 64;
type Pixels = Pick<ImageData, "width" | "height" | "data">;
type Fragment = { depth: number; order: number; alpha: number; r: number; g: number; b: number };

function composite(
  output: Uint8ClampedArray,
  offset: number,
  depth: number,
  opaqueOrder: number,
  layers: Fragment[],
) {
  // The base pixel is either opaque or untouched. Accumulate premultiplied colors
  // and only convert back to straight RGBA when writing the final pixel.
  let r = output[offset],
    g = output[offset + 1],
    b = output[offset + 2],
    a = output[offset + 3] / 255;
  layers.sort((left, right) => left.depth - right.depth);
  for (const layer of layers) {
    // At equal depth a later opaque face covers earlier decals on the same plane.
    if (layer.depth < depth || (layer.depth === depth && layer.order < opaqueOrder)) continue;
    const keep = 1 - layer.alpha;
    r = layer.r * layer.alpha + r * keep;
    g = layer.g * layer.alpha + g * keep;
    b = layer.b * layer.alpha + b * keep;
    a = layer.alpha + a * keep;
  }
  output[offset] = r / a;
  output[offset + 1] = g / a;
  output[offset + 2] = b / a;
  output[offset + 3] = a * 255;
}

// Directions towards the client's two inventory lights, with y up and z towards the player.
const lights: Record<GuiLight, Point[]> = {
  front: [
    [-0.22252, 0.1715, 0.95973],
    [-0.21501, 0.97183, 0.09657],
  ],
  side: [
    [-0.93344, 0.26269, -0.2443],
    [-0.10357, 0.97661, 0.18845],
  ],
};

export function rasterize(
  faces: Face[],
  gui: Transform | undefined,
  images: ReadonlyMap<string, Pixels>,
  light: GuiLight = "side",
) {
  const target: Point = gui
    ? [8 + gui.translation[0], 8 + gui.translation[1], 8 + gui.translation[2]]
    : center;
  const rotate = transform(center, gui?.rotation ?? zero, gui?.scale ?? unit, target);
  const project = (point: Point): Point => {
    const [x, y, z] = rotate(point);
    return [(x * size) / 16, ((16 - y) * size) / 16, (z * size) / 16];
  };
  const turn = transform(zero, gui?.rotation ?? zero, unit, zero);
  const brightness = (normal: Point) => {
    const direction = turn(normal);
    const diffuse = lights[light].reduce((sum, l) => sum + Math.max(0, dot(l, direction)), 0);
    return Math.min(1, 0.4 + 0.6 * diffuse);
  };
  const output = new Uint8ClampedArray(size * size * 4);
  // Process one scanline at a time. Even dense stacks of transparent faces only
  // retain fragments for a single row, and opaque pixels need no fragment lists.
  const depth = new Float64Array(size);
  const opaqueOrder = new Int32Array(size);
  const fragments = Array.from({ length: size }, (): Fragment[] => []);
  const rows = Array.from({ length: size }, (): ((py: number) => void)[] => []);
  for (const [order, face] of faces.entries()) {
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
    const shade = face.shade ? brightness(face.normal) : 1;
    const [u0, v0, u1, v1] = face.uv;
    const x0 = Math.max(0, Math.floor(x + Math.min(0, dx) + Math.min(0, ex)));
    const y0 = Math.max(0, Math.floor(y + Math.min(0, dy) + Math.min(0, ey)));
    const x1 = Math.min(size, x + Math.max(0, dx) + Math.max(0, ex));
    const y1 = Math.min(size, y + Math.max(0, dy) + Math.max(0, ey));
    const scan = (py: number) => {
      for (let px = x0; px < x1; px++) {
        const ox = px + 0.5 - x,
          oy = py + 0.5 - y;
        let s = (ox * ey - oy * ex) / det,
          t = (oy * dx - ox * dy) / det;
        if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
        const d = z + s * dz + t * ez;
        if (depth[px] > d) continue;
        for (let turn = 0; turn < face.turns % 4; turn++) [s, t] = [t, 1 - s];
        const u = Math.floor(((u0 + s * (u1 - u0)) * image.width) / 16);
        const v = Math.floor(((v0 + t * (v1 - v0)) * image.height) / 16);
        const source =
          4 *
          ((((v % image.height) + image.height) % image.height) * image.width +
            (((u % image.width) + image.width) % image.width));
        const alpha = image.data[source + 3];
        // The client discards samples below a tenth.
        if (alpha < 25.5) continue;
        const r = image.data[source] * shade,
          g = image.data[source + 1] * shade,
          b = image.data[source + 2] * shade;
        if (alpha < 255) {
          fragments[px].push({ depth: d, order, alpha: alpha / 255, r, g, b });
        } else {
          depth[px] = d;
          opaqueOrder[px] = order;
          const offset = 4 * (py * size + px);
          output[offset] = r;
          output[offset + 1] = g;
          output[offset + 2] = b;
          output[offset + 3] = 255;
        }
      }
    };
    for (let py = y0; py < y1; py++) rows[py].push(scan);
  }
  for (const [py, row] of rows.entries()) {
    depth.fill(-Infinity);
    opaqueOrder.fill(-1);
    for (const scan of row) scan(py);
    for (const [px, layers] of fragments.entries()) {
      if (!layers.length) continue;
      composite(output, 4 * (py * size + px), depth[px], opaqueOrder[px], layers);
      layers.length = 0;
    }
  }
  return output;
}
