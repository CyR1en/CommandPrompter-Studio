import { glow, seed } from "./island";

type Context = CanvasRenderingContext2D;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d")!;
}

// Wrap the noise at every scale so the last column blends into the first.
function noise(x: number, steps: number, row: number) {
  const start = Math.floor(x * steps);
  const t = x * steps - start;
  const weight = t * t * (3 - 2 * t);
  const offset = row * 257 + steps * 1049;
  return seed(offset + start) * (1 - weight) + seed(offset + ((start + 1) % steps)) * weight;
}

function cloudBank(ctx: Context) {
  const width = 384;
  const grid = surface(width, 32);
  // The broad profile controls where clouds gather. Each overlapping row
  // catches light along a different, block-stepped upper edge.
  for (let x = 0; x < width; x++) {
    const field = (steps: number, z = 0) => noise(x / width, steps, z + 13);
    const cover = clamp(2.7 * (0.64 * field(11) + 0.36 * field(21) - 0.33));
    for (let z = 0; z < 4; z++) {
      const rise = 0.6 * field(29, z) + 0.27 * field(57, z) + 0.13 * field(120, z);
      const depth = cover * (0.2 + rise) * (1 - z * 0.15);
      const base = 20 + z + Math.round(field(16) * 5);
      const peak = base - Math.round(16 * depth);
      const light = 0.2 + 0.61 * rise + 0.18 * field(169, z);
      for (let y = peak; y < base; y++) {
        const edge = light * Math.exp((peak - y) / 4.3) * (1 - 0.17 * z);
        grid.globalAlpha = Math.min(1, (base - y) / 8) * Math.min(1, depth * 2.2);
        grid.fillStyle = `rgb(${6 + 95 * edge}, ${28 + 147 * edge}, ${65 + 205 * edge})`;
        grid.fillRect(x, y, 1, 1);
      }
    }
  }
  // Enlarge the grid once with crisp edges. Let the browser interpolate
  // subpixel movement of the finished texture as it drifts across the sky.
  const tile = surface(width * 8, 192);
  tile.imageSmoothingEnabled = false;
  tile.drawImage(grid.canvas, 0, 0, tile.canvas.width, tile.canvas.height);
  return ctx.createPattern(tile.canvas, "repeat")!;
}

// Cut the three small islands out once in source coordinates so that clouds
// can pass behind them. Each frame only needs the small transparent sprites.
function outcrop(art: HTMLImageElement, x: number, y: number, w: number, h: number, shape: string) {
  const layer = surface(w, h);
  layer.translate(-x, -y);
  layer.clip(new Path2D(shape));
  layer.drawImage(art, 0, 0);
  return layer.canvas;
}

export function createSky(ctx: Context, art: HTMLImageElement) {
  const clouds = cloudBank(ctx);
  const west = outcrop(
    art,
    692,
    422,
    122,
    105,
    "M692 466L705 462L710 449L717 462L725 457L728 436L734 451L731 458L752 455L766 458L767 452L775 424L784 453L776 454V459H791L796 446L800 455V461L813 464V475L808 477L804 484L801 499L800 475L790 480L787 522H783L782 491L778 496V502L768 506V512L760 514L754 521L745 523V515L738 511L730 509V500L724 498L721 526L719 473L708 476V470Z",
  );
  const east = outcrop(
    art,
    1687,
    316,
    70,
    68,
    "M1687 345L1694 343L1697 335L1700 342H1703L1706 329L1711 340L1716 339L1723 316L1729 336L1724 339L1734 340L1738 324L1742 340L1756 345V353L1750 357V360H1744V364L1739 368L1736 367L1731 373L1725 383L1718 378V372L1711 370L1707 364L1702 367V361L1697 357L1695 365L1693 355L1687 353Z",
  );
  const falls = outcrop(
    art,
    936,
    169,
    99,
    87,
    "M936 207L947 202L951 193L954 201L969 199V195H961L971 169L982 193H974V199H983L989 194L992 204L1001 202L1004 192L1009 201L1015 184L1019 193L1016 202L1024 198L1027 205L1034 206V215L1029 220L1024 233L1023 222L1016 223V255H1008V228L1003 235L996 237V240L991 239L984 250L979 244L975 244L969 237L963 234V229L957 225L954 237L951 214L943 212Z",
  );

  let left = 0,
    top = 0,
    width = 0,
    height = 0;
  let x = 0,
    y = 0,
    targetX = 0,
    targetY = 0,
    scroll = 0;
  let lightX = 0,
    lightY = 0,
    brightness = 0;

  // Work in the 887-unit coordinate system of the foreground. Resize the view,
  // never the world, when the phone rotates or its browser chrome changes.
  function resize(island: HTMLCanvasElement) {
    const bounds = ctx.canvas.getBoundingClientRect();
    const anchor = island.getBoundingClientRect();
    const unit = 887 / anchor.width;
    left = (bounds.left - anchor.left) * unit;
    top = (bounds.top - anchor.top) * unit;
    width = bounds.width * unit;
    height = bounds.height * unit;
    // Limit fill cost on wide displays to roughly one foreground canvas.
    const scale = Math.min(devicePixelRatio, 1.75, 887 / Math.sqrt(bounds.width * bounds.height));
    ctx.canvas.width = Math.round(bounds.width * scale);
    ctx.canvas.height = Math.round(bounds.height * scale);
    const sx = ctx.canvas.width / width;
    const sy = ctx.canvas.height / height;
    ctx.setTransform(sx, 0, 0, sy, -left * sx, -top * sy);
  }

  function point(event: PointerEvent) {
    if (!event.isPrimary) return;
    const bounds = ctx.canvas.getBoundingClientRect();
    lightX = left + ((event.clientX - bounds.left) * width) / bounds.width;
    lightY = top + ((event.clientY - bounds.top) * height) / bounds.height;
    targetX = clamp(lightX / 887) * 2 - 1;
    targetY = clamp(lightY / 887) * 2 - 1;
    brightness = 1;
  }

  function release() {
    targetX = targetY = 0;
  }

  function draw(time: number, dt: number) {
    const ease = 1 - Math.exp(-5 * dt);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    scroll += (clamp(window.scrollY / 380) - scroll) * ease;
    brightness *= Math.exp(-2 * dt);
    ctx.clearRect(left, top, width, height);
    if (brightness > 0.01) {
      const focus = Math.max(top + 225, Math.min(lightY, top + height - 225));
      glow(ctx, lightX, focus, 285, 225, "#2097ed", brightness * 0.21);
    }

    // Sparse, stable stars. Bright stars get a small four-point glint.
    for (let i = Math.floor(left / 19) - 2; i < (left + width) / 19 + 2; i++) {
      const u = i * 19 + 14 * seed(i + 2) - 8 * x;
      const v = -137 + seed(i + 97) * 674 - 6 * y + 73 * scroll;
      const size = 1.5 + 2.8 * seed(i + 135) ** 3;
      const near = brightness * clamp(1 - ((u - lightX) ** 2 + (v - lightY) ** 2) / 48000);
      ctx.fillStyle = i % 4 ? "#a8d8ff" : "#f2fff9";
      const twinkle = 0.26 + 0.5 * seed(i + 122) + 0.16 * Math.sin(time * 1.1 + i);
      const altitude = clamp((v + 125) / 135);
      ctx.globalAlpha = clamp(twinkle + near) * altitude;
      ctx.fillRect(u, v, size, size);
      const glint = size > 4 ? 1 : near * near;
      if (glint > 0.01) {
        glow(ctx, u + 2, v + 2, 15, 15, "#51b8ff", (0.18 + near * 0.35) * glint * altitude);
        ctx.globalAlpha *= glint;
        ctx.fillRect(u - 4, v + 1.5, 12, 1.3);
        ctx.fillRect(u + 1.5, v - 4, 1.3, 12);
      }
    }
    function bank(level: number, scale: number, drift: number, opacity: number, start: number) {
      const origin = start + (time - x * 4) * drift;
      const horizon = level - y * drift * 2 + (92 - drift * 4) * scroll;
      ctx.save();
      ctx.translate(origin, horizon - 96 * scale);
      ctx.scale(scale, scale * 0.83);
      ctx.fillStyle = clouds;
      ctx.globalAlpha = opacity;
      ctx.fillRect((left - origin) / scale - 1, 0, width / scale + 2, 168);
      ctx.restore();
    }

    bank(253, 1.28, 3.5, 0.45, 2180);
    bank(374, 0.97, 5.2, 0.4, 1884);
    ctx.globalAlpha = 0.48;
    ctx.drawImage(west, Math.max(-228, left * 0.53 - 61) - x * 16, 422 + scroll * 61 - y * 9);
    ctx.globalAlpha = 0.7;
    ctx.drawImage(east, Math.min(906, left + width - 106) - x * 13, 316 + scroll * 58 - y * 8);
    ctx.save();
    ctx.translate(49 - 22 * x, 169 + scroll * 51 - 13 * y);
    ctx.globalAlpha = 0.89;
    ctx.drawImage(falls, 0, 0);
    ctx.fillStyle = "#52d4ff";
    ctx.globalAlpha = 0.26;
    for (let i = 0; i < 7; i++) {
      const age = (time * (1 + 0.4 * seed(i)) + i / 7) % 1;
      ctx.fillRect(72 + i, 40 + 42 * age, 1.5, 6);
    }
    glow(ctx, 75, 87, 36, 19, "#3895f7", 0.45);
    glow(ctx, 75, 87, 12, 7, "#77cdff", 0.35 + 0.06 * Math.sin(time * 3));
    ctx.restore();
    bank(558, 1.71, 7.3, 0.47, 2694);
    bank(670, 2.26, 10.5, 0.53, 3350);
    bank(798, 2.38, 14, 0.59, 4060);
    ctx.globalAlpha = 1;
    return x;
  }

  return { resize, point, release, draw };
}
