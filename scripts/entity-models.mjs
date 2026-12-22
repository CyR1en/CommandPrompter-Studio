// Box models for the items Minecraft draws with code instead of a JSON model.
// Sizes, texture offsets and poses match the client's entity layer definitions.

// Functions from point to point stand in for the client's matrix stack.
export const compose = (outer, inner) => (p) => outer(inner(p));
export const identity = (p) => p;

function rotation([x, y, z]) {
  const [cx, cy, cz] = [x, y, z].map(Math.cos),
    [sx, sy, sz] = [x, y, z].map(Math.sin);
  return ([a, b, c]) => {
    [b, c] = [b * cx - c * sx, b * sx + c * cx];
    [a, c] = [a * cy + c * sy, c * cy - a * sy];
    return [a * cz - b * sz, a * sz + b * cz, c];
  };
}

function quaternion([x, y, z, w]) {
  return ([a, b, c]) => {
    const t = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
    return [
      a + w * t[0] + y * t[2] - z * t[1],
      b + w * t[1] + z * t[0] - x * t[2],
      c + w * t[2] + x * t[1] - y * t[0],
    ];
  };
}

// The "transformation" of an item definition, in the 16 unit space of model elements.
export function transformation(value) {
  if (!value) return identity;
  const { translation, left_rotation, scale, right_rotation } = value;
  const left = quaternion(left_rotation),
    right = quaternion(right_rotation);
  return (p) => left(right(p).map((v, i) => v * scale[i])).map((v, i) => v + 16 * translation[i]);
}

function direction(place, normal) {
  const origin = place([0, 0, 0]);
  const moved = place(normal).map((v, i) => v - origin[i]);
  const length = Math.hypot(...moved);
  return moved.map((v) => v / length);
}

export function placeFace(place, face) {
  return { ...face, plane: face.plane.map(place), normal: direction(place, face.normal) };
}

// Entity cutouts have no back-face culling, so the inside of a box can show.
function reverse(face) {
  const [a, b, c] = face.plane,
    [u, v, U, V] = face.uv;
  return {
    ...face,
    plane: [b, a, c.map((x, i) => x + b[i] - a[i])],
    uv: [U, v, u, V],
    normal: face.normal.map((n) => -n),
  };
}

const directions = {
  down: [0, -1, 0],
  up: [0, 1, 0],
  west: [-1, 0, 0],
  north: [0, 0, -1],
  east: [1, 0, 0],
  south: [0, 0, 1],
};

function boxFaces({ at, size: [w, h, d], uv: [u, v], grow = 0, mirror, sides }, [width, height]) {
  const [x, y, z] = at.map((n) => n - grow),
    [X, Y, Z] = [at[0] + w + grow, at[1] + h + grow, at[2] + d + grow];
  // Each side unfolds from its top left corner along the texture's two axes.
  const unfolded = {
    down: [
      [x, y, Z],
      [X, y, Z],
      [x, y, z],
      [u + d, v, u + d + w, v + d],
    ],
    up: [
      [x, Y, z],
      [X, Y, z],
      [x, Y, Z],
      [u + d + w, v + d, u + d + 2 * w, v],
    ],
    west: [
      [x, y, Z],
      [x, y, z],
      [x, Y, Z],
      [u, v + d, u + d, v + d + h],
    ],
    north: [
      [x, y, z],
      [X, y, z],
      [x, Y, z],
      [u + d, v + d, u + d + w, v + d + h],
    ],
    east: [
      [X, y, z],
      [X, y, Z],
      [X, Y, z],
      [u + d + w, v + d, u + 2 * d + w, v + d + h],
    ],
    south: [
      [X, y, Z],
      [x, y, Z],
      [X, Y, Z],
      [u + 2 * d + w, v + d, u + 2 * (d + w), v + d + h],
    ],
  };
  return Object.entries(unfolded)
    .filter(([side]) => !sides || sides.includes(side))
    .map(([side, [a, b, c, rect]]) => {
      const face = {
        plane: [a, b, c],
        normal: directions[side],
        uv: rect.map((n, i) => (n * 16) / (i % 2 ? height : width)),
        turns: 0,
        shade: true,
      };
      if (!mirror) return face;
      // Reflecting the box turns every side inside out. Restore the winding.
      const [nx, ny, nz] = face.normal;
      const plane = face.plane.map(([px, py, pz]) => [x + X - px, py, pz]);
      return { ...reverse({ ...face, plane }), normal: [-nx, ny, nz] };
    });
}

function partFaces({ offset = [0, 0, 0], rotate, scale = 1, boxes = [], parts = [] }, sheet) {
  const turn = rotate ? rotation(rotate) : identity;
  const place = (p) => turn(p.map((v) => v * scale)).map((v, i) => v + offset[i]);
  return [
    ...boxes.flatMap((box) => boxFaces(box, sheet)),
    ...parts.flatMap((part) => partFaces(part, sheet)),
  ].map((face) => placeFace(place, face));
}

const box = (uv, at, size, extra) => ({ uv, at, size, ...extra });
const skull = [box([0, 0], [-4, -8, -4], [8, 8, 8])];
const hat = box([32, 0], [-4, -8, -4], [8, 8, 8], { grow: 0.25 });
const humanoid = { sheet: [64, 64], boxes: [...skull, hat] };
const mob = { sheet: [64, 32], boxes: skull };

const heads = {
  skeleton: { ...mob, texture: "entity/skeleton/skeleton" },
  wither_skeleton: { ...mob, texture: "entity/skeleton/wither_skeleton" },
  creeper: { ...mob, texture: "entity/creeper/creeper" },
  zombie: { ...humanoid, texture: "entity/zombie/zombie" },
  player: { ...humanoid, texture: "entity/player/slim/steve" },
  piglin: {
    texture: "entity/piglin/piglin",
    sheet: [64, 64],
    boxes: [
      box([0, 0], [-5, -8, -4], [10, 8, 8]),
      box([31, 1], [-2, -4, -5], [4, 4, 1]),
      box([2, 4], [2, -2, -5], [1, 2, 1]),
      box([2, 0], [-3, -2, -5], [1, 2, 1]),
    ],
    parts: [
      { offset: [4.5, -6, 0], rotate: [0, 0, -0.7], boxes: [box([51, 6], [0, 0, -2], [1, 5, 4])] },
      { offset: [-4.5, -6, 0], rotate: [0, 0, 0.7], boxes: [box([39, 6], [-1, 0, -2], [1, 5, 4])] },
    ],
  },
  dragon: {
    texture: "entity/enderdragon/dragon",
    sheet: [256, 256],
    offset: [0, -5.99, 0],
    scale: 0.75,
    boxes: [
      box([176, 44], [-6, -1, -24], [12, 5, 16]),
      box([112, 30], [-8, -8, -10], [16, 16, 16]),
      box([0, 0], [-5, -12, -4], [2, 4, 6], { mirror: true }),
      box([112, 0], [-5, -3, -22], [2, 2, 4], { mirror: true }),
      box([0, 0], [3, -12, -4], [2, 4, 6]),
      box([112, 0], [3, -3, -22], [2, 2, 4]),
    ],
    parts: [
      { offset: [0, 4, -8], rotate: [0.2, 0, 0], boxes: [box([176, 65], [-6, 0, -16], [12, 4, 16])] },
    ],
  },
};

const chest = [
  box([0, 19], [1, 0, 1], [14, 10, 14]),
  box([0, 0], [1, 9, 1], [14, 5, 14]),
  box([0, 0], [7, 7, 15], [2, 4, 1]),
];
const flag = {
  offset: [0, -44, 0],
  rotate: [-0.0025 * Math.PI, 0, 0],
  boxes: [box([0, 0], [-10, 0, -2], [20, 40, 1])],
};
const potPlane = [box([1, 0], [0, 0, 0], [14, 16, 0], { sides: ["north"] })];
const potLid = [box([-14, 13], [0, 0, 0], [14, 0, 14])];

const dyes = {
  white: 0xf9fffe,
  orange: 0xf9801d,
  magenta: 0xc74ebd,
  light_blue: 0x3ab3da,
  yellow: 0xfed83d,
  lime: 0x80c71f,
  pink: 0xf38baa,
  gray: 0x474f52,
  light_gray: 0x9d9d97,
  cyan: 0x169c9c,
  purple: 0x8932b8,
  blue: 0x3c44aa,
  brown: 0x835432,
  green: 0x5e7c16,
  red: 0xb02e26,
  black: 0x1d1d21,
};

const path = (value) => value.replace(/^minecraft:/, "");
// Layers draw in order. The later one wins where two share a surface.
const renderers = {
  chest: ({ texture }) => [
    { texture: "entity/chest/" + path(texture), sheet: [64, 64], boxes: chest, cull: true },
  ],
  shulker_box: ({ texture }) => [
    {
      texture: "entity/shulker/" + path(texture),
      sheet: [64, 64],
      offset: [0, 24, 0],
      boxes: [box([0, 28], [-8, -8, -8], [16, 8, 16]), box([0, 0], [-8, -16, -8], [16, 12, 16])],
    },
  ],
  banner: ({ color }) => [
    {
      texture: "entity/banner/banner_base",
      sheet: [64, 64],
      boxes: [box([44, 0], [-1, -42, -1], [2, 42, 2]), box([0, 42], [-10, -44, -1], [20, 2, 2])],
      parts: [flag],
      cull: true,
    },
    {
      texture: "entity/banner/base",
      sheet: [64, 64],
      parts: [flag],
      color: dyes[color],
      cull: true,
    },
  ],
  conduit: () => [
    {
      texture: "entity/conduit/base",
      sheet: [32, 16],
      boxes: [box([0, 0], [-3, -3, -3], [6, 6, 6])],
      cull: true,
    },
  ],
  shield: () => [
    {
      texture: "entity/shield/shield_base_nopattern",
      sheet: [64, 64],
      boxes: [box([0, 0], [-6, -11, -2], [12, 22, 1]), box([26, 0], [-1, -3, -1], [2, 6, 6])],
      cull: true,
    },
  ],
  decorated_pot: () => [
    {
      texture: "entity/decorated_pot/decorated_pot_base",
      sheet: [32, 32],
      parts: [
        {
          offset: [0, 37, 16],
          rotate: [Math.PI, 0, 0],
          boxes: [
            box([0, 0], [4, 17, 4], [8, 3, 8], { grow: -0.1 }),
            box([0, 5], [5, 20, 5], [6, 1, 6], { grow: 0.2 }),
          ],
        },
        { offset: [1, 16, 1], boxes: potLid },
        { offset: [1, 0, 1], boxes: potLid },
      ],
      cull: true,
    },
    {
      texture: "entity/decorated_pot/decorated_pot_side",
      sheet: [16, 16],
      parts: [
        { offset: [15, 16, 1], rotate: [0, 0, Math.PI], boxes: potPlane },
        { offset: [1, 16, 1], rotate: [0, -Math.PI / 2, Math.PI], boxes: potPlane },
        { offset: [15, 16, 15], rotate: [0, Math.PI / 2, Math.PI], boxes: potPlane },
        { offset: [1, 16, 15], rotate: [Math.PI, 0, 0], boxes: potPlane },
      ],
      cull: true,
    },
  ],
  copper_golem_statue: ({ texture, pose }) => {
    if (pose !== "standing") throw new Error("No box model for a " + pose + " statue.");
    const legs = [box([0, 27], [-4, 0, -2], [4, 5, 4]), box([16, 27], [0, 0, -2], [4, 5, 4])];
    return [
      {
        texture: path(texture).replace(/^textures\/|\.png$/g, ""),
        sheet: [64, 64],
        rotate: [0, 0, Math.PI],
        parts: [
          {
            offset: [0, -5, 0],
            boxes: [box([0, 15], [-4, -6, -3], [8, 6, 6]), ...legs],
            parts: [
              {
                offset: [0, -6, 0],
                boxes: [
                  box([0, 0], [-4, -5, -5], [8, 5, 10], { grow: 0.015 }),
                  box([56, 0], [-1, -2, -6], [2, 3, 2]),
                  box([37, 8], [-1, -9, -1], [2, 4, 2], { grow: -0.015 }),
                  box([37, 0], [-2, -13, -2], [4, 4, 4], { grow: -0.015 }),
                ],
              },
              { offset: [-4, -6, 0], boxes: [box([36, 16], [-3, -1, -2], [3, 10, 4])] },
              { offset: [4, -6, 0], boxes: [box([50, 16], [0, -1, -2], [3, 10, 4])] },
            ],
          },
        ],
      },
    ];
  },
  head: ({ kind }) => [heads[kind]],
  player_head: ({ texture }) => [{ ...heads.player, ...(texture ? { texture } : {}) }],
};

export function entityFaces(model) {
  const layers = renderers[path(model.type)]?.(model);
  if (!layers) throw new Error("Unknown special item model " + model.type);
  return layers.flatMap((layer) =>
    partFaces(layer, layer.sheet)
      .flatMap((face) => (layer.cull ? [face] : [face, reverse(face)]))
      .map((face) => ({ ...face, texture: layer.texture, color: layer.color })),
  );
}
