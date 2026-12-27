import { readFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { z } from "zod";
import {
  importLocalFeatures,
  positions,
  styleSchema,
  type MapSnapshot,
  type Position,
} from "@nox-map/core";
import { readGeoPackage } from "./geopackage.js";
import { publishMap, rasterSize } from "./output.js";

const name = z.string().trim().min(1);
const number = z.number().finite();
const layerSchema = z.strictObject({
  id: name,
  title: name,
  table: name.optional(),
  idField: name.optional(),
  labelField: name.default("name"),
  descriptionField: name.optional(),
  metadataFields: z.array(name).default([]),
  visible: z.boolean().default(true),
  opacity: number.min(0).max(1).default(1),
  minZoom: number.optional(),
  maxZoom: number.optional(),
  style: styleSchema.strict().optional(),
});
const configSchema = z.strictObject({
  mapId: name,
  title: name.optional(),
  snapshotId: name.default("base"),
  extent: z.tuple([number, number, number, number]),
  units: name,
  scale: number.positive().default(1),
  yAxis: z.enum(["up", "down"]).default("up"),
  background: name.optional(),
  layers: z.array(layerSchema).min(1),
});

export interface GisImportOptions {
  input: string;
  config: string;
  out: string;
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

function features(
  input: unknown,
  layer: z.infer<typeof layerSchema>,
  gpkg: boolean,
  transform: { origin: Position; scale: number; yAxis: "up" | "down" },
) {
  const field = layer.idField ?? (gpkg ? "fid" : undefined);
  const entities = importLocalFeatures(input, {
    ...transform,
    layerId: layer.id,
    id: (feature, index) => {
      const value = field
        ? (feature.properties as Record<string, unknown> | null)?.[field]
        : feature.id;
      if ((typeof value !== "string" && typeof value !== "number") || !String(value).trim())
        throw new Error(
          `${layer.id}, row ${index + 1}: missing stable ID in ${field ?? "feature.id"}`,
        );
      return `${layer.id}:${value}`;
    },
  });
  for (const entity of entities) {
    const row = entity.metadata ?? {};
    const label = row[layer.labelField];
    const description = layer.descriptionField && row[layer.descriptionField];
    entity.label = typeof label === "string" ? label : undefined;
    if (typeof description === "string") entity.description = description;
    // The viewer displays metadata. Publish only fields explicitly selected by the author.
    delete entity.metadata;
    if (layer.metadataFields.length)
      entity.metadata = Object.fromEntries(
        layer.metadataFields.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]]),
      );
  }
  return entities;
}

/** Import planar coordinates as a local NoX map. No geographic reprojection is performed. */
export async function importGis(options: GisImportOptions): Promise<MapSnapshot> {
  const config = configSchema.parse(await readJson(options.config));
  const { mapId, snapshotId, units, scale, yAxis, layers } = config;
  const [left, bottom, right, top] = config.extent;
  const w = (right - left) * scale,
    h = (top - bottom) * scale;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0)
    throw new Error("Expected an increasing, finite GIS extent [minX,minY,maxX,maxY]");
  const origin: Position = [left, yAxis === "up" ? top : bottom];
  const gpkg = extname(options.input).toLowerCase() === ".gpkg";
  if (!gpkg && (layers.length !== 1 || layers[0].table))
    throw new Error("A local FeatureCollection needs exactly one layer without a table");
  const collections = gpkg
    ? await readGeoPackage(
        options.input,
        layers.map((layer) => ({
          table: layer.table ?? layer.id,
          fields: [
            layer.idField ?? "fid",
            layer.labelField,
            ...(layer.descriptionField ? [layer.descriptionField] : []),
            ...layer.metadataFields,
          ],
        })),
      )
    : [await readJson(options.input)];
  const snapshot: MapSnapshot = {
    schemaVersion: 1,
    mapId,
    snapshotId,
    title: config.title ?? mapId,
    coordinateSystem: { kind: "local", units },
    bounds: [0, 0, w, h],
    sources: [],
    layers: layers.map(({ id, title, visible, opacity, minZoom, maxZoom, style }, i) => ({
      id,
      title,
      type: "vector",
      order: i + 1,
      visible,
      opacity,
      minZoom,
      maxZoom,
      style,
    })),
    entities: layers.flatMap((layer, i) =>
      features(collections[i], layer, gpkg, { origin, scale, yAxis }),
    ),
  };
  for (const entity of snapshot.entities) {
    if (positions(entity).some(([x, y]) => x < 0 || y < 0 || x > w || y > h))
      throw new Error(
        `${entity.id} lies outside the configured extent. Check the source grid and extent.`,
      );
  }
  const input = config.background && resolve(dirname(options.config), config.background);
  if (input) {
    const { width, height } = await rasterSize(input);
    const unitsPerPixel = w / width;
    if (Math.abs(height * unitsPerPixel - h) > 1e-6 * Math.max(w, h))
      throw new Error("The background aspect ratio must match the GIS extent");
    const placement = { id: "base", origin: [0, 0] as Position, width, height, unitsPerPixel };
    snapshot.sources.push(
      width * height > 16_777_216
        ? {
            ...placement,
            type: "raster-pyramid",
            template: "./tiles/{z}/{x}/{y}.png",
            tileSize: 256,
            maxLevel: 0,
          }
        : { ...placement, type: "image", asset: { uri: "./background.webp" } },
    );
    snapshot.layers.unshift({
      id: "base",
      title: "Base map",
      type: "raster",
      sourceId: "base",
      order: 0,
      visible: true,
      opacity: 1,
    });
  }
  return publishMap(resolve(options.out), snapshot, input);
}
