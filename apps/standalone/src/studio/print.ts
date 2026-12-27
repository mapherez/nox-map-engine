import type { Position } from "@nox-map/browser";
import { kinds, type World, symbol, type Relief, elevationPixels } from "@nox-map/authoring";
import { studio as en } from "../locales/studio";

function regionLabel(points: Position[]): Position {
  const ys = points.map((p) => p[1]),
    y = (Math.max(...ys) + Math.min(...ys)) / 2;
  const cuts: number[] = [];
  for (const [i, [x, v]] of points.entries()) {
    const [a, b] = points[(i + 1) % points.length];
    if (v <= y !== b <= y) cuts.push(x + ((y - v) * (a - x)) / (b - v));
  }
  cuts.sort((a, b) => a - b);
  let length = 0,
    mid = points[0][0];
  for (let i = 1; i < cuts.length; i += 2) {
    if (cuts[i] - cuts[i - 1] > length) {
      length = cuts[i] - cuts[i - 1];
      mid = (cuts[i] + cuts[i - 1]) / 2;
    }
  }
  return [mid, y];
}

// Export the whole world at terrain resolution, independent of the current viewport.
export async function printWorld(
  world: World,
  relief: Relief,
  elevation: boolean,
  labels: boolean,
) {
  const { width, height } = relief;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(
    new ImageData(elevation ? elevationPixels(relief) : relief.rgba, width, height),
    0,
    0,
  );
  const sx = width / world.width,
    sy = height / world.height;
  const unit = Math.min(width / 1150, height / 720);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const f of world.features) {
    if (kinds[f.kind] !== "LineString") continue;
    ctx.beginPath();
    for (const [x, y] of f.points) ctx.lineTo(x * sx, y * sy);
    const water = f.kind === "river";
    ctx.strokeStyle = water ? "#c5dfc2" : "#724b2c";
    ctx.lineWidth = unit * (water ? 2.45 : 3.6);
    ctx.stroke();
    ctx.strokeStyle = water ? "#307594" : "#f5deaa";
    ctx.lineWidth = 1.6 * unit;
    if (!water) ctx.setLineDash([6 * unit, 4 * unit]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = (title: string, x: number, y: number, size: number, dark = false) => {
    ctx.font = `${dark ? "italic " : ""}bold ${size * unit}px Georgia,serif`;
    ctx.strokeStyle = dark ? "#fbe3afde" : "#1d1914";
    ctx.fillStyle = dark ? "#472410" : "#fff0c8";
    ctx.lineWidth = 3.5 * unit;
    const inset = Math.min(width / 2, ctx.measureText(title).width / 2 + 6);
    x = Math.max(inset, Math.min(width - inset, x));
    y = Math.max((size * unit) / 2, Math.min(height - (size * unit) / 2, y));
    ctx.strokeText(title, x, y, width - 12);
    ctx.fillText(title, x, y, width - 12);
  };
  if (labels)
    for (const f of world.features) {
      if (!f.name) continue;
      const type = kinds[f.kind];
      if (type === "Polygon") {
        const [x, y] = regionLabel(f.points);
        label(f.name, x * sx, y * sy, 20, true);
      } else if (type === "Point") {
        const x = f.points[0][0] * sx,
          y = f.points[0][1] * sy;
        const drawing = symbol(f.kind);
        if (drawing) {
          const icon = new Image();
          icon.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(drawing);
          await icon.decode();
          const size = (f.kind === "pillar" ? 86 : f.kind === "tree" ? 82 : 55) * unit;
          ctx.drawImage(icon, x - size / 2, y - size * 0.86, size, size);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, 5 * unit, 0, Math.PI * 2);
          ctx.fillStyle = "#f5cb6a";
          ctx.fill();
          ctx.strokeStyle = "#231f18";
          ctx.lineWidth = unit * 2;
          ctx.stroke();
        }
        label(f.name, x, y + 20 * unit, 18);
      } else {
        const [x, y] = f.points[Math.floor(f.points.length / 2)];
        label(f.name, x * sx, y * sy - 12 * unit, 14);
      }
    }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(en.noImage))), "image/png"),
  );
}
