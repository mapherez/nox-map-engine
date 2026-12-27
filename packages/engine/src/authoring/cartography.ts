import type { Entity, EntityStyle, MapSnapshot, Position } from "@nox-map/core";
import { kinds, type Shape, type World } from "./world";
import { symbol } from "./symbols";
import type { Relief } from "./terrain";

// The editable control points remain unchanged. Both the valley and the blue ink
// follow the same subdivided path, including every confluence drawn by the author.
export function inkPaths(world: World): World {
  const features = world.features.map((f) => {
    if (f.kind !== "river") return f;
    let seed = world.seed;
    for (const letter of f.id) seed = Math.imul(seed, 31) + letter.charCodeAt(0);
    const points: Position[] = [f.points[0]];
    const append = (a: Position, b: Position, steps: number) => {
      if (!steps) {
        points.push(b);
        return;
      }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const offset = (seed / 4294967296 - 0.5) * 0.27;
      const mid: Position = [
        (a[0] + b[0]) / 2 + (b[1] - a[1]) * offset,
        (a[1] + b[1]) / 2 + (a[0] - b[0]) * offset,
      ];
      mid[0] = Math.max(0, Math.min(world.width, mid[0]));
      mid[1] = Math.max(0, Math.min(world.height, mid[1]));
      append(a, mid, steps - 1);
      append(mid, b, steps - 1);
    };
    for (let i = 1; i < f.points.length; i++)
      append(
        f.points[i - 1],
        f.points[i],
        Math.max(0, Math.min(5, Math.ceil(Math.log2(800 / f.points.length)))),
      );
    return { ...f, points };
  });
  return { ...world, features };
}

export const palette = {
  land: "#ebd9b2",
  mountains: "#dacbbb",
  rock: "#b8a795",
  forest: "#73c887",
  desert: "#eaaa6c",
  river: "#75cbe3",
  road: "#ebc27c",
  city: "#f5c27c",
  tree: "#a4d288",
  pillar: "#ed795a",
  cave: "#b7c8b7",
  place: "#f6db95",
};
function labelStyle(f: Shape, compact: boolean): EntityStyle {
  const title = f.kind === "desert",
    size = compact ? 13 : title ? 20 : 18;
  return {
    font: `bold ${title ? "italic " : ""}${size}px Georgia, serif`,
    textColor: title ? "#422511" : "#fff2cb",
    textHaloColor: title ? "#fae3b2cc" : "#231f18",
    textHaloWidth: compact ? 3 : 4,
  };
}

function entity(f: Shape, compact: boolean): Entity | undefined {
  const base = { id: f.id, label: f.name || undefined, description: f.description || undefined };
  const paint = labelStyle(f, compact);
  switch (kinds[f.kind]) {
    case "Point": {
      const px = (compact ? 0.68 : 1) * (f.kind === "pillar" ? 86 : f.kind === "tree" ? 82 : 55);
      const style: EntityStyle = {
        ...paint,
        fill: palette[f.kind],
        stroke: "#292315",
        strokeWidth: 2,
        radius: 5,
        labelOffset: [0, compact ? 14 : 20],
        priority: f.kind === "pillar" ? 3 : 1,
        selected: { textColor: "#fff072" },
        hover: { textColor: "#fff072" },
      };
      if (symbol(f.kind))
        Object.assign(style, { icon: { uri: f.kind }, size: [px, px], anchor: [0.5, 0.86] });
      return {
        ...base,
        layerId: "places",
        geometry: { type: "Point", coordinates: f.points[0] },
        style,
      };
    }
    case "LineString":
      return {
        ...base,
        layerId: "paths",
        geometry: { type: "LineString", coordinates: f.points },
        style:
          f.kind === "river"
            ? {
                stroke: "#377e99",
                strokeWidth: compact ? 1 : 1.75,
                casingColor: "#cce5cb",
                casingWidth: 0.45,
                labelOffset: [0, -10],
              }
            : {
                stroke: "#f5deaa",
                strokeDash: [6, 5],
                strokeWidth: 2,
                casingColor: "#724b2c",
                casingWidth: 1,
              },
      };
    case "Polygon": {
      if (!f.name) return;
      const border = { stroke: "#fff1b1", strokeWidth: 1.7, strokeDash: [7, 6] };
      return {
        ...base,
        layerId: "regions",
        geometry: { type: "Polygon", coordinates: [[...f.points, f.points[0]]] },
        style: {
          ...paint,
          fill: "transparent",
          stroke: "transparent",
          strokeWidth: 0,
          hover: border,
          selected: border,
        },
      };
    }
  }
}

export function elevationPixels(relief: Relief) {
  const pixels = new Uint8ClampedArray(relief.rgba.length);
  for (let i = 0; i < relief.metres.length; i++) {
    const m = relief.metres[i],
      t = Math.sqrt(Math.min(1, Math.abs(m) / 5500)),
      p = i * 4;
    if (m < 0) {
      pixels[p] = 66 - 54 * t;
      pixels[p + 1] = 132 - 95 * t;
      pixels[p + 2] = 148 - 96 * t;
    } else {
      const band = m % 500 < 25 ? 22 : 0;
      pixels[p] = 48 + 204 * t - band;
      pixels[p + 1] = 89 + 148 * t - band;
      pixels[p + 2] = 69 + 145 * t * t - band;
    }
    pixels[p + 3] = 255;
  }
  return pixels;
}

export function cartography(
  world: World,
  relief: Pick<Relief, "width" | "height">,
  compact: boolean,
  elevation: boolean,
): MapSnapshot {
  const sources: MapSnapshot["sources"] = ["physical", "elevation"].map((id) => ({
    type: "image",
    id,
    origin: [0, 0],
    width: relief.width,
    height: relief.height,
    unitsPerPixel: world.width / relief.width,
    asset: { uri: id },
  }));
  const map: MapSnapshot = {
    mapId: "studio",
    snapshotId: "draft",
    title: world.title,
    schemaVersion: 1,
    coordinateSystem: { kind: "local", units: "km" },
    bounds: [0, 0, world.width, world.height],
    sources,
    layers: [
      ...sources.map(({ id }, order) => ({
        id,
        title: id,
        order,
        visible: order === 0 || elevation,
        opacity: 1,
        type: "raster" as const,
        sourceId: id,
      })),
      ...["paths", "regions", "places"].map((id, i) => ({
        id,
        title: id,
        order: i + 2,
        visible: true,
        opacity: 1,
        type: "vector" as const,
      })),
    ],
    entities: world.features.map((f) => entity(f, compact)).filter((e) => e !== undefined),
  };
  return map;
}
