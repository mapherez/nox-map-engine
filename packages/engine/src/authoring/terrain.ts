import type { Position } from "@nox-map/core";
import type { Kind, World } from "./world";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const a = clamp(x);
  return a * a * (3 - 2 * a);
};

function fieldNoise(seed: number) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const values = Float32Array.from({ length: 65536 }, () => random() * 2 - 1);
  return (x: number, y: number) => {
    const a = Math.floor(x),
      b = Math.floor(y);
    x -= a;
    y -= b;
    x = x * x * (3 - 2 * x);
    y = y * y * (3 - 2 * y);
    const k = a & 255,
      l = (a + 1) & 255,
      i = (b & 255) * 256,
      j = ((b + 1) & 255) * 256;
    return (
      (values[i + k] * (1 - x) + values[i + l] * x) * (1 - y) +
      (values[j + k] * (1 - x) + values[j + l] * x) * y
    );
  };
}

// A fixed-size signed distance grid keeps coastlines and biome transitions consistent
// at different raster resolutions. Overlapping polygons of one kind form a union.
function distances(world: World, kind: Kind, width: number, height: number) {
  const size = width * height,
    mask = new Uint8Array(size);
  const sx = width / world.width,
    sy = height / world.height;
  for (const shape of world.features) {
    if (shape.kind !== kind) continue;
    const points = shape.points.map(([x, y]) => [x * sx, y * sy]);
    if (kind === "river") {
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1],
          dx = points[i][0] - x,
          dy = points[i][1] - y;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
        for (let j = 0; j <= steps; j++) {
          const a = Math.floor(x + (dx * j) / steps),
            b = Math.floor(y + (dy * j) / steps);
          if (a >= 0 && a < width && b >= 0 && b < height) mask[a + b * width] = 1;
        }
      }
      continue;
    }
    const rows = Array.from({ length: height }, () => [] as number[]);
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i],
        [u, v] = points[(i + 1) % points.length];
      for (let row = Math.ceil(Math.min(y, v) - 0.5); row < Math.max(y, v) - 0.5; row++)
        rows[row].push(x + ((u - x) * (row + 0.5 - y)) / (v - y));
    }
    for (const [j, edges] of rows.entries()) {
      edges.sort((a, b) => a - b);
      for (let k = 1; k < edges.length; k += 2)
        mask.fill(
          1,
          j * width + Math.ceil(edges[k - 1] - 0.5),
          j * width + Math.ceil(edges[k] - 0.5),
        );
    }
  }
  // Two chamfer passes with orthogonal and diagonal neighbours.
  const d = new Float32Array(size).fill(2000);
  for (let i = 0; i < size; i++) {
    const x = i % width;
    if (
      (x > 0 && mask[i] !== mask[i - 1]) ||
      (x < width - 1 && mask[i] !== mask[i + 1]) ||
      (i >= width && mask[i] !== mask[i - width]) ||
      (i < size - width && mask[i] !== mask[i + width])
    )
      d[i] = 0.5;
    if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 1);
    if (i >= width)
      d[i] = Math.min(
        d[i],
        d[i - width] + 1,
        x > 0 ? d[i - width - 1] + 1.414 : 2000,
        x < width - 1 ? d[i - width + 1] + 1.414 : 2000,
      );
  }
  for (let i = size - 1; i >= 0; i--) {
    const x = i % width;
    if (x < width - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
    if (i < size - width)
      d[i] = Math.min(
        d[i],
        d[i + width] + 1,
        x > 0 ? d[i + width - 1] + 1.414 : 2000,
        x < width - 1 ? d[i + width + 1] + 1.414 : 2000,
      );
  }
  for (let i = 0; i < size; i++) if (!mask[i]) d[i] = -d[i];
  return (x: number, y: number) => {
    x = Math.min(width - 1.001, Math.max(0, x - 0.5));
    y = Math.min(height - 1.001, Math.max(0, y - 0.5));
    const a = Math.floor(x),
      b = Math.floor(y),
      p = a + b * width;
    x -= a;
    y -= b;
    return (
      (1 - y) * (d[p] * (1 - x) + d[p + 1] * x) +
      y * (d[p + width] * (1 - x) + d[p + width + 1] * x)
    );
  };
}

export interface Relief {
  width: number;
  height: number;
  rgba: Uint8ClampedArray<ArrayBuffer>;
  metres: Int16Array<ArrayBuffer>;
}

// Synthetic signed elevations in metres. Only artist-drawn rivers carve valleys.
// Noise affects relief and shore detail, never a marker's world coordinates.
export function terrain(world: World, longest = 2400): Relief {
  const scale = 1200 / Math.max(world.width, world.height);
  const w = Math.round(scale * world.width),
    h = Math.round(scale * world.height);
  const width = Math.round((w * longest) / 1200),
    height = Math.round((h * longest) / 1200);
  const size = width * height,
    noise = fieldNoise(world.seed);
  const rgba = new Uint8ClampedArray(size * 4),
    metres = new Int16Array(size);
  const land = distances(world, "land", w, h),
    mountains = distances(world, "mountains", w, h);
  const forest = distances(world, "forest", w, h),
    desert = distances(world, "desert", w, h);
  const rock = distances(world, "rock", w, h),
    river = distances(world, "river", w, h);
  const pillars: Position[] = world.features
    .filter((f) => f.kind === "pillar")
    .map(({ points: [p] }) => [p[0] * scale, p[1] * scale]);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = ((i + 0.5) * w) / width,
        y = ((j + 0.5) * h) / height,
        p = i + j * width;
      const a = noise(x / 66 + 2, y / 74 + 9),
        b = noise(x / 23, y / 21 - 3);
      const c = noise(x / 7, y / 6),
        d = noise(x / 2.5, y / 2.2 - 52),
        grain = noise(x * 1.8 - 23, y * 1.8);
      const u = x + 24 * a + 12 * b + 4 * c + 1.3 * d;
      const v =
        y +
        26 * noise(x / 80 + 22, y / 79) +
        11 * noise(x / 26, y / 24 + 33) +
        3 * noise(x / 8 - 3, y / 8) +
        d;
      const cliff = smooth((rock(x, y) + 20) / 40);
      const edge = land(x, y) + (1 - 0.65 * cliff) * (a * 7 + b * 11 + c * 6) + d * 2 + grain;
      let r, g, blue;
      if (edge <= 0) {
        const depth = -edge,
          shoal = Math.exp(-depth / 37),
          shelf = Math.exp(-depth / 10);
        const foam = Math.exp(-depth / 1.6);
        const wave = depth < 55 && depth % 8 < 0.7 ? 3 : 0;
        const tint = 3 * a + 2 * b + 1.6 * c + 2 * grain + wave;
        r = 13 + 10 * shoal + 64 * shelf + 113 * foam + tint;
        g = 44 + 59 * shoal + 56 * shelf + 59 * foam + tint;
        blue = 59 + 59 * shoal + 45 * shelf + 26 * foam + tint;
        metres[p] = -Math.max(1, Math.round(4200 * (1 - Math.exp(-depth / 120)) * (1 + a * 0.08)));
      } else {
        const volcanic = pillars.reduce((heat, [px, py]) => {
          const qx = x - px,
            qy = y - py;
          return Math.max(heat, Math.exp(-(qx * qx + qy * qy) / 2800));
        }, 0);
        const arid = smooth((desert(x, y) + 13 + b * 15 + c * 6 + d * 3) / 26);
        const wood = smooth((forest(x, y) + 14 + b * 12 + c * 8 + d * 3) / 30);
        const ridge = smooth((mountains(u, v) + 32) / 67);
        const meander = Math.max(0, -river(x, y));
        const valley = 0.25 + 0.75 * smooth(meander / 23);
        let xx = u / 44 + 13,
          yy = v / 36 - 6,
          rough = 0.07,
          amp = 0.47;
        for (let k = 0; k < 6; k++) {
          const tooth = 1 - Math.abs(noise(xx, yy));
          rough += amp * tooth * tooth;
          const tx = 1.69 * xx + 1.23 * yy;
          yy = 1.69 * yy - 1.23 * xx;
          xx = tx;
          amp *= 0.51;
        }
        const lava =
          arid *
          smooth(
            0.65 +
              0.72 * noise(u / 85 + 37, v / 93 - 47) +
              0.4 * noise(u / 31 + 1, v / 24) +
              0.18 * c,
          );
        const crags =
          (ridge * 0.96 + cliff * 0.48 + 0.59 * volcanic + 0.19 * lava) * rough * valley;
        const hill = (0.12 + 0.06 * a + 0.03 * b) * rough;
        const dunes =
          Math.sin(0.83 * x + 0.38 * y + 3 * c + 10 * b + 14 * a + 1.4 * d) * (1 - lava);
        const altitude =
          (0.033 +
            hill * (1 - arid * 0.42) +
            crags +
            volcanic * 0.08 +
            c * 0.006 +
            d * 0.004 +
            arid * dunes * 0.006 +
            grain * 0.0015) *
          (0.62 + 0.38 * valley) *
          smooth(edge / (20 - 16 * cliff));
        metres[p] = Math.max(1, Math.round(altitude * 6400));
        const snow = smooth((altitude - 0.58 + 0.04 * d) / 0.31) * (1 - volcanic) * (1 - arid);
        const outcrop = smooth((crags - 0.08) / 0.25);
        const moisture =
          noise(u / 98 + 51, v / 84 - 10) + 0.4 * noise(u / 36 + 41, v / 36) + 0.2 * c + 0.11 * d;
        const grass = smooth(0.35 + 0.75 * moisture + 0.4 * (1 - valley));
        const grove = smooth((moisture - 0.15) * 2.1) * 0.46;
        const leaves = Math.max(wood, grove) * (1 - outcrop * 0.72);
        const thicket = leaves * clamp(0.87 + 0.4 * d + grain * 0.35);
        const shade = a * 9 + b * 5 + c * 5 + grain * 7 + leaves * (d * 17 + grain * 12);
        r = 204 - 55 * grass - 54 * thicket;
        g = 178 - 17 * grass - 55 * thicket;
        blue = 112 - 23 * grass - 31 * thicket;
        r += (39 + 17 * d + 17 * c - r) * wood;
        g += (90 + 15 * d + 15 * c - g) * wood;
        blue += (56 + 8 * d - blue) * wood;
        const stone = Math.max(outcrop, cliff * 0.78);
        r += (151 - r) * stone;
        g += (136 - g) * stone;
        blue += (120 - blue) * stone;
        r += (249 - r) * snow;
        g += (246 - g) * snow;
        blue += (231 - blue) * snow;
        const burnt = clamp(volcanic * 1.12 + arid * (0.035 + 0.34 * lava + 0.12 * b - 0.07 * c));
        const sand = arid * (1 - volcanic);
        r += (230 + 10 * dunes - r) * sand;
        g += (158 + 9 * dunes - g) * sand;
        blue += (90 + 5 * dunes - blue) * sand;
        r += (57 - r) * burnt;
        g += (42 - g) * burnt;
        blue += (45 - blue) * burnt;
        const vein = volcanic * clamp((0.05 - Math.abs(noise(u / 12, v / 12))) * 25);
        r += vein * 148;
        g += vein * 28;
        const beach = (1 - cliff) * (1 - smooth(edge / 5));
        r += (237 - r) * beach;
        g += (210 - g) * beach;
        blue += (152 - blue) * beach;
        r += shade;
        g += shade;
        blue += shade;
      }
      const k = p * 4;
      rgba[k] = r;
      rgba[k + 1] = g;
      rgba[k + 2] = blue;
      rgba[k + 3] = 255;
    }
  // North-west lighting, shaded independently of the colour ramp.
  for (let p = width; p < size - width; p++) {
    if (metres[p] <= 0 || p % width === 0 || p % width === width - 1) continue;
    const dx = ((metres[p + 1] - metres[p - 1]) * width) / w / 240;
    const dy = ((metres[p + width] - metres[p - width]) * height) / h / 240;
    const sun = (0.78 + 0.48 * dx + 0.4 * dy) / Math.sqrt(1 + dx * dx + dy * dy);
    const contrast = (Math.max(-0.15, sun) - 0.73) * 0.83;
    for (let k = p * 4; k < p * 4 + 3; k++) rgba[k] = rgba[k] * (1 + contrast) + contrast * 16;
  }
  return { width, height, rgba, metres };
}
