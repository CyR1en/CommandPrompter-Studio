// The canvas covers just the right half of island.webp. Use coordinates from the
// original 1774 × 887 illustration so the water and lighting stay on their marks.
type Context = CanvasRenderingContext2D;
type Point = [number, number];

export function glow(
  ctx: Context,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  strength: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(1, color + "00");
  ctx.fillStyle = light;
  ctx.globalAlpha = strength;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function polygon(ctx: Context, points: Point[]) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
}

// Feather the sky behind the moving block into the painted light on the platform.
// This mask is fixed to the original silhouette, so we can paint it just once.
function illuminatedAir() {
  const layer = document.createElement("canvas");
  layer.width = 270;
  layer.height = 254;
  const ctx = layer.getContext("2d")!;
  ctx.translate(-1190, -150);
  polygon(ctx, [
    [1222, 210],
    [1312, 176],
    [1434, 195],
    [1434, 339],
    [1353, 371],
    [1222, 351],
  ]);
  ctx.fill();
  ctx.lineJoin = "round";
  for (let width = 2; width <= 40; width += 2) {
    ctx.globalAlpha = 0.31 * (1 - width / 42);
    ctx.lineWidth = width;
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-in";
  const sky = ctx.createLinearGradient(0, 166, 0, 375);
  sky.addColorStop(0, "#003c54");
  sky.addColorStop(1, "#046887");
  ctx.fillStyle = sky;
  ctx.fillRect(1190, 150, 270, 254);
  ctx.globalCompositeOperation = "source-atop";
  glow(ctx, 1332, 381, 144, 92, "#03fbb8", 0.96);
  glow(ctx, 1283, 277, 140, 143, "#00b985", 0.37);
  return layer;
}

function cube(ctx: Context, art: HTMLImageElement, time: number, gaze: number, pulse: number) {
  const lift = 18 * (1 - Math.cos(time * 1.24)) + 13 * pulse;
  const yaw = 0.115 * Math.sin(time * 0.81) + 0.105 * gaze;
  const pitch = 0.26;
  const tilt = pitch * (1 - lift / 350);
  const cx = 1328;
  const cy = 203.5;
  const left: Point = [1223.5, 211];
  const front: Point = [1352.5, 231];
  const right: Point = [1432.8, 196];

  // Project the horizontal plane about the block's vertical axis. Both sides
  // share the rotated top edges, keeping the corners joined throughout the turn.
  function project([x, y]: Point): Point {
    const dx = x - cx;
    const dz = (y - cy) / pitch;
    return [
      cx + dx * Math.cos(yaw) - dz * Math.sin(yaw),
      cy - lift + tilt * (dx * Math.sin(yaw) + dz * Math.cos(yaw)),
    ];
  }

  function texture(corners: Point[], light: number) {
    polygon(ctx, corners);
    ctx.save();
    ctx.clip();
    ctx.drawImage(art, 1216, 168, 224, 208, 1216, 168, 224, 208);
    ctx.fillStyle = `rgba(131, 255, 217, ${Math.max(0, light) + 0.13 * pulse})`;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = "#baffea99";
    ctx.stroke();
  }

  function side(a: Point, b: Point, height: number, light: number) {
    const [x, y] = project(a);
    const [endX, endY] = project(b);
    const width = b[0] - a[0];
    ctx.save();
    ctx.transform((endX - x) / width, (endY - y - (b[1] - a[1])) / width, 0, 1, x, y);
    ctx.translate(-a[0], -a[1]);
    texture([a, b, [b[0], b[1] + height], [a[0], a[1] + 139]], light);
    if (a === left) {
      // The terminal cursor pulses in the plane of the front face.
      const blink = Math.sin(time * 1.3) ** 8;
      glow(ctx, 1310, 315, 44, 20, "#acffdf", 0.68 * blink);
    }
    ctx.restore();
  }

  glow(ctx, cx, 260 - lift, 171 + 83 * pulse, 166 + 65 * pulse, "#17fbc4", 0.23 + 0.4 * pulse);
  glow(ctx, cx, 354 - lift, 148, 48, "#1bffc2", 0.34);
  glow(ctx, cx, 395, 118 + lift, 31 + lift / 4, "#7affd3", 0.5 - lift / 100);
  for (let i = 0; i < 10; i++) {
    const age = (time * (0.5 + 0.3 * seed(i)) + i / 10) % 1;
    const x = cx + 124 * (seed(i + 2) - 0.5) + 6 * Math.sin(4 * age);
    ctx.fillStyle = `rgba(201, 255, 233, ${Math.sin(age * Math.PI) * 0.83})`;
    ctx.fillRect(x, 394 - 70 * age, 2.7, 2.7);
  }
  side(left, front, 139, 0.02 - yaw * 0.15);
  side(front, right, 142, 0.05 + yaw * 0.4);

  ctx.save();
  ctx.translate(cx, cy - lift);
  ctx.scale(1, tilt);
  ctx.rotate(yaw);
  ctx.scale(1, 1 / pitch);
  ctx.translate(-cx, -cy);
  texture([left, front, right, [1312, 177]], 0.035);
  ctx.restore();
}

// Stable offsets for each particle keep the flow continuous across frames.
export function seed(index: number) {
  const value = Math.sin(127.1 * index) * 43758.5453;
  return value - Math.floor(value);
}

function water(ctx: Context, time: number) {
  ctx.save();
  // Reflections travel towards the lip of the stream.
  ctx.fillStyle = "#d6ffff";
  for (let i = 0; i < 24; i++) {
    const across = seed(i);
    const age = (time * (0.6 + across * 0.26) + i / 24) % 1;
    const x = 1073 + across * 39 - age * (79 - across * 25);
    const y = 487 + across * 7 + age * 30;
    ctx.globalAlpha = Math.sin(Math.PI * age) * 0.56;
    ctx.fillRect(x, y, 3 + 9 * seed(i * 13), 1.8);
  }

  // Over the edge, the flow accelerates and the streaks lengthen as they fall.
  for (let i = 0; i < 120; i++) {
    const across = seed(i);
    const age = (time * (0.64 + 0.18 * seed(i * 17)) + i / 120) % 1;
    const x = 988 + 69 * across + 5 * Math.max(0, 1 - age * 9) ** 2;
    const y = 517 + across * 8 + 87 * age + 173 * age * age;
    ctx.fillStyle = i % 3 === 0 ? "#0054b4" : across > 0.54 ? "#48ccff" : "#8afaff";
    ctx.globalAlpha = (0.15 + 0.21 * seed(i * 3)) * Math.min(1, (1 - age) * 6, age * 30);
    ctx.fillRect(x, y, 1.5 + 3.5 * seed(i * 5), 4 + age * (12 + 21 * seed(i * 19)));
  }

  // Fine spray arcs out of the mist on either side.
  ctx.fillStyle = "#adfaff";
  for (let i = 0; i < 46; i++) {
    const age = (time * (0.8 + 0.6 * seed(i * 7)) + i / 46) % 1;
    const x = 1023 + (i % 2 ? 1 : -1) * (24 + age * (28 + 64 * seed(i * 9)));
    const y = 765 - 17 * seed(i * 11) - age * (55 + 155 * seed(i * 5)) + 195 * age * age;
    const size = 1.2 + 2 * seed(i * 17);
    ctx.globalAlpha = Math.min(1 - age, age * 5) * 0.8;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
  glow(ctx, 1000 + 11 * Math.sin(time * 2), 766, 71, 44, "#adfaff", 0.33 + 0.07 * Math.sin(time * 3));
}

function lights(ctx: Context, time: number, pulse: number) {
  for (const [x, y] of [
    [1169, 374],
    [1493, 397],
  ]) {
    const flame = 0.29 + 0.1 * Math.sin(3 * time + x) + 0.055 * Math.sin(8 * time + y);
    glow(ctx, x, y, 54, 54, "#ffac24", flame);
    glow(ctx, x, y, 19, 21, "#fff8a8", flame + 0.14);
    glow(ctx, x, y + 76, 66, 17, "#ffc245", flame * 0.51);
  }
  // Little square motes lift off the two sides of the platform.
  for (let i = 0; i < 14; i++) {
    const age = (time * (0.17 + 0.1 * seed(i * 5)) + i / 14) % 1;
    const radius = 56 + 76 * Math.sin(age * 2.65) + 20 * Math.sin(i * 5 + time * 0.8);
    const x = 1329 + (i % 2 ? 1 : -1) * radius * (1 + 0.29 * pulse);
    const y = 401 - age * (209 + 100 * seed(i * 11) + 80 * pulse);
    const size = 2 + seed(i * 9) * 4.5 + 3 * pulse;
    const intensity = Math.sin(age * Math.PI) ** 2;
    glow(ctx, x, y, size * 3.9, size * 3.9, "#03ffba", 0.32 * intensity);
    ctx.fillStyle = `rgba(123, 255, 216, ${intensity})`;
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }
}

let air: HTMLCanvasElement | undefined;

export function drawIsland(
  ctx: Context,
  art: HTMLImageElement,
  time: number,
  gaze: number,
  pulse: number,
) {
  ctx.setTransform(1, 0, 0, 1, -887, 0);
  ctx.clearRect(887, 0, 887, 887);
  ctx.drawImage((air ??= illuminatedAir()), 1190, 150);
  cube(ctx, art, time, gaze, pulse);
  water(ctx, time);
  lights(ctx, time, pulse);
}
