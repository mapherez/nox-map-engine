import { importLocalFeatures, type Position } from "@nox-map/core";

// Projects are local FeatureCollections in metres, north up. The editor uses km, south down.
export const kinds = {
  place: "Point",
  city: "Point",
  pillar: "Point",
  cave: "Point",
  tree: "Point",
  river: "LineString",
  road: "LineString",
  land: "Polygon",
  mountains: "Polygon",
  forest: "Polygon",
  desert: "Polygon",
  rock: "Polygon",
} as const;
export type Kind = keyof typeof kinds;
export interface Shape {
  id: string;
  kind: Kind;
  name: string;
  description: string;
  points: Position[];
}
export interface World {
  title: string;
  width: number;
  height: number;
  seed: number;
  features: Shape[];
}

export function checkShape(f: Shape, { width, height }: Pick<World, "width" | "height">) {
  const type = kinds[f.kind];
  const count = f.points.length;
  if (
    (type === "Point" && count !== 1) ||
    (type === "LineString" && count < 2) ||
    (type === "Polygon" && count < 3)
  )
    throw new Error("Complete the geometry first.");
  for (const [x, y] of f.points)
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > width || y > height)
      throw new Error("A vertex falls outside the map.");
  if (
    type !== "Point" &&
    f.points.some(([x, y], i) => {
      const next = f.points[i + 1] ?? (type === "Polygon" ? f.points[0] : undefined);
      return next && next[0] === x && next[1] === y;
    })
  )
    throw new Error("Two consecutive vertices coincide.");
  if (type === "Polygon") {
    const area = f.points.reduce((sum, [x, y], i) => {
      const [u, v] = f.points[(i + 1) % count];
      return sum + x * v - y * u;
    }, 0);
    if (Math.abs(area) < 1e-8) throw new Error("A region needs an area.");
  }
}

export function validateWorld(world: World) {
  const { width, height, title, seed, features } = world;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 100 ||
    ![width, height].every((n) => Number.isFinite(n) && n >= 1 && n <= 100000) ||
    Math.max(width / height, height / width) > 5 ||
    !Number.isSafeInteger(seed)
  )
    throw new Error(
      "Choose a title and dimensions between 1 and 100,000 km with an aspect ratio up to 5:1.",
    );
  if (features.length > 2000 || features.reduce((n, f) => n + f.points.length, 0) > 30000)
    throw new Error("A draft can have up to 2,000 features and 30,000 vertices.");
  const ids = new Set<string>();
  for (const f of features) {
    if (!f.id || ids.has(f.id) || !Object.hasOwn(kinds, f.kind))
      throw new Error("Invalid kind or duplicate identifier.");
    ids.add(f.id);
    checkShape(f, world);
  }
  return world;
}

function samePoint(a: Position, b: Position) {
  return a[0] === b[0] && a[1] === b[1];
}

/** Match only exact shared control points. Never snap unrelated nearby features. */
export function connections(world: World, marker: Shape) {
  if (kinds[marker.kind] !== "Point") return [];
  return world.features.filter(
    (f) => kinds[f.kind] !== "Point" && f.points.some((p) => samePoint(p, marker.points[0])),
  );
}

export function putShape(world: World, shape: Shape, follow: boolean): World {
  checkShape(shape, world);
  const previous = world.features.find((f) => f.id === shape.id);
  if (!previous) return { ...world, features: [...world.features, shape] };
  const linked = new Set(follow ? connections(world, previous) : []);
  return {
    ...world,
    features: world.features.map((f) => {
      if (f === previous) return shape;
      if (!linked.has(f)) return f;
      return {
        ...f,
        points: f.points.map((p) => (samePoint(p, previous.points[0]) ? shape.points[0] : p)),
      };
    }),
  };
}

export function readProject(value: unknown): World {
  if (
    !value ||
    typeof value !== "object" ||
    !("atlas" in value) ||
    !value.atlas ||
    typeof value.atlas !== "object" ||
    !("version" in value.atlas) ||
    value.atlas.version !== 1
  )
    throw new Error("Open an Atlas project (.atlas.json).");
  const { title, width, height, seed } = value.atlas as unknown as World;
  const world = validateWorld({ title, width, height, seed, features: [] });
  const entities = importLocalFeatures(value, {
    layerId: "draft",
    origin: [0, height * 1000],
    scale: 0.001,
    yAxis: "up",
    id: (f) => {
      const key = (f.properties as Record<string, unknown> | null)?.atlas_id ?? f.id;
      return typeof key === "string" ? key.trim() : "";
    },
  });
  const features = entities.map(({ id, geometry, metadata }) => {
    const kind = metadata?.kind;
    if (
      typeof kind !== "string" ||
      !Object.hasOwn(kinds, kind) ||
      kinds[kind as Kind] !== geometry.type
    )
      throw new Error(`Unsupported feature type for ${id}.`);
    const name = metadata?.name ?? "",
      description = metadata?.description ?? "";
    if (
      typeof name !== "string" ||
      name.length > 100 ||
      typeof description !== "string" ||
      description.length > 5000
    )
      throw new Error(`Invalid text for ${id}.`);
    let points: Position[];
    if (geometry.type === "Point") points = [geometry.coordinates];
    else if (geometry.type === "LineString") points = geometry.coordinates;
    else if (geometry.type === "Polygon" && geometry.coordinates.length === 1)
      points = geometry.coordinates[0].slice(0, -1);
    else throw new Error("Use single-part shapes without holes.");
    // Decimal dimensions can be a fraction of a floating-point unit out after the m → km conversion.
    for (const point of points) {
      if (Math.abs(point[0] - width) < 1e-9) point[0] = width;
      if (Math.abs(point[1] - height) < 1e-9) point[1] = height;
    }
    return { id, kind: kind as Kind, name, description, points };
  });
  return validateWorld({ ...world, features });
}

export function writeProject(world: World) {
  const { features, ...settings } = validateWorld(world);
  return {
    type: "FeatureCollection",
    atlas: { version: 1, ...settings },
    features: features.map(({ id, kind, name, description, points }) => {
      const type = kinds[kind];
      const coords = points.map(([x, y]) => [x * 1000, (world.height - y) * 1000]);
      const coordinates =
        type === "Point" ? coords[0] : type === "LineString" ? coords : [[...coords, coords[0]]];
      return {
        type: "Feature",
        properties: { atlas_id: id, kind, name, description },
        geometry: { type, coordinates },
      };
    }),
  };
}

export function newWorld(title: string, width: number, height: number, seed: number): World {
  const outline = [
    [0.08, 0.42],
    [0.2, 0.19],
    [0.42, 0.12],
    [0.56, 0.22],
    [0.77, 0.18],
    [0.91, 0.4],
    [0.73, 0.64],
    [0.78, 0.83],
    [0.5, 0.9],
    [0.28, 0.68],
    [0.11, 0.76],
  ];
  return validateWorld({
    title,
    width,
    height,
    seed,
    features: [
      {
        id: "mainland",
        kind: "land",
        name: "",
        description: "",
        points: outline.map(([x, y]) => [x * width, y * height]),
      },
    ],
  });
}
