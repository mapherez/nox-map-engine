import { en as locale } from "./locales/en.js";
import type { Entity, Position } from "./types.js";
import { entitySchema, MapError, validateGeographicGeometry, positions } from "./validation.js";

export interface FeatureImportOptions {
  layerId: string;
  id?: (feature: Record<string, unknown>, index: number) => string;
}
export interface LocalImportOptions extends FeatureImportOptions {
  /** Source coordinate corresponding to the top left of the local map. */
  origin?: Position;
  /** Output map units per source unit. */
  scale?: number;
  yAxis: "up" | "down";
}

export function importGeoJSON(input: unknown, options: FeatureImportOptions): Entity[] {
  if (input && typeof input === "object" && "crs" in input)
    throw new MapError("INVALID_GEOJSON", locale.unsupportedGeoJsonCrs);
  return readFeatures(input, options, validateGeographicGeometry);
}

/** Read an explicitly local FeatureCollection. No CRS inference or reprojection. */
export function importLocalFeatures(input: unknown, options: LocalImportOptions): Entity[] {
  const { origin = [0, 0], scale = 1, yAxis } = options;
  if (
    !Number.isFinite(scale) ||
    scale <= 0 ||
    origin.length !== 2 ||
    !origin.every(Number.isFinite) ||
    (yAxis !== "up" && yAxis !== "down")
  )
    throw new MapError("INVALID_TRANSFORM", locale.invalidLocalTransform);
  return readFeatures(input, options, (entity) => {
    // Schema parsing has already copied the positions. Do not mutate the source file.
    for (const p of positions(entity)) {
      p[0] = (p[0] - origin[0]) * scale;
      p[1] = (yAxis === "up" ? origin[1] - p[1] : p[1] - origin[1]) * scale;
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]))
        throw new MapError("INVALID_TRANSFORM", locale.invalidLocalTransform);
    }
  });
}

function readFeatures(
  input: unknown,
  options: FeatureImportOptions,
  processGeometry: (entity: Entity) => void,
): Entity[] {
  if (
    !input ||
    typeof input !== "object" ||
    (input as Record<string, unknown>).type !== "FeatureCollection" ||
    !Array.isArray((input as Record<string, unknown>).features)
  )
    throw new MapError("INVALID_GEOJSON", locale.expectedFeatureCollection);
  const ids = new Set<string>();
  return (input as { features: Record<string, unknown>[] }).features.map((f, index) => {
    if (!f || f.type !== "Feature") throw new MapError("INVALID_GEOJSON", locale.expectedFeature);
    const id =
      options.id?.(f, index) ??
      (typeof f.id === "string" || typeof f.id === "number" ? String(f.id) : undefined);
    if (!id || ids.has(id)) throw new MapError("INVALID_GEOJSON", locale.featureNeedsUniqueId);
    ids.add(id);
    const metadata = f.properties ?? {};
    const parsed = entitySchema.safeParse({
      id,
      layerId: options.layerId,
      geometry: f.geometry,
      metadata,
    });
    if (!parsed.success)
      throw new MapError("INVALID_GEOJSON", `Feature ${id}: ${parsed.error.message}`);
    const entity = parsed.data as Entity;
    processGeometry(entity);
    const label = entity.metadata?.name;
    if (typeof label === "string") entity.label = label;
    return entity;
  });
}
