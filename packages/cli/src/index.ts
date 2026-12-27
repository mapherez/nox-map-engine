import { resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Camera, MapSnapshot, Position } from "@nox-map/core";
import { publishMap, rasterSize } from "./output.js";
import { importGis } from "./gis.js";
export { importGis, type GisImportOptions } from "./gis.js";
export interface PrepareOptions {
  input: string;
  out: string;
  mapId: string;
  snapshotId?: string;
  title?: string;
  unitsPerPixel?: number;
  origin?: Position;
  initialView?: Camera;
  format?: "png" | "jpeg";
}
export async function prepareMap(options: PrepareOptions): Promise<MapSnapshot> {
  const input = resolve(options.input),
    out = resolve(options.out);
  const scale = options.unitsPerPixel ?? 1,
    origin = options.origin ?? [0, 0];
  if (!Number.isFinite(scale) || scale <= 0 || origin.some((n) => !Number.isFinite(n)))
    throw new Error("Invalid unitsPerPixel or origin");
  if (!options.mapId?.trim()) throw new Error("mapId is required");
  const { width, height } = await rasterSize(input);
  return publishMap(
    out,
    {
      schemaVersion: 1,
      mapId: options.mapId,
      snapshotId: options.snapshotId ?? "base",
      title: options.title ?? options.mapId,
      coordinateSystem: { kind: "local", units: "map-unit" },
      bounds: [origin[0], origin[1], origin[0] + width * scale, origin[1] + height * scale],
      initialView: options.initialView,
      sources: [
        {
          id: "base",
          type: "raster-pyramid",
          template: `./tiles/{z}/{x}/{y}.${options.format === "jpeg" ? "jpg" : "png"}`,
          tileSize: 256,
          width,
          height,
          unitsPerPixel: scale,
          origin,
          maxLevel: Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / 256))),
        },
      ],
      layers: [
        {
          id: "base",
          title: "Base map",
          type: "raster",
          sourceId: "base",
          order: 0,
          visible: true,
          opacity: 1,
        },
        {
          id: "entities",
          title: "Entities",
          type: "vector",
          cluster: { distance: 40 },
          order: 1,
          visible: true,
          opacity: 1,
        },
      ],
      entities: [],
    },
    input,
  );
}
export async function run(args: string[]): Promise<void> {
  if (!args.length || args.includes("--help")) {
    console.log(
      "nox-map prepare <image> --out <new-directory> --map-id <id> [--units-per-pixel 1] [--snapshot-id base] [--title Title] [--format png|jpeg] [--center-x X --center-y Y --zoom Z]\nnox-map import-gis <file.gpkg|file.geojson> --config <config.json> --out <new-directory>",
    );
    return;
  }
  if (args[0] === "import-gis") {
    const { values, positionals } = parseArgs({
      args: args.slice(1),
      allowPositionals: true,
      options: { config: { type: "string" }, out: { type: "string" } },
    });
    if (positionals.length !== 1 || !values.config || !values.out)
      throw new Error("Provide one input file, --config and --out");
    const snapshot = await importGis({
      input: positionals[0],
      config: values.config,
      out: values.out,
    });
    console.log(`Imported ${snapshot.entities.length} features into ${resolve(values.out)}`);
    return;
  }
  if (args[0] !== "prepare") throw new Error("Expected command: prepare or import-gis");
  const { values, positionals } = parseArgs({
    args: args.slice(1),
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "map-id": { type: "string" },
      "snapshot-id": { type: "string" },
      title: { type: "string" },
      "units-per-pixel": { type: "string" },
      format: { type: "string" },
      "center-x": { type: "string" },
      "center-y": { type: "string" },
      zoom: { type: "string" },
    },
  });
  if (positionals.length !== 1 || !values.out || !values["map-id"])
    throw new Error("Provide one input image, --out and --map-id");
  if (values.format && !["png", "jpeg"].includes(values.format))
    throw new Error("Format must be png or jpeg");
  const hasView = [values["center-x"], values["center-y"], values.zoom].filter(
    (v) => v !== undefined,
  ).length;
  if (hasView && hasView !== 3)
    throw new Error("Initial viewport requires --center-x, --center-y and --zoom");
  const snapshot = await prepareMap({
    input: positionals[0],
    out: values.out,
    mapId: values["map-id"],
    snapshotId: values["snapshot-id"],
    title: values.title,
    unitsPerPixel:
      values["units-per-pixel"] === undefined ? undefined : Number(values["units-per-pixel"]),
    format: values.format as "png" | "jpeg" | undefined,
    initialView: hasView
      ? {
          center: [Number(values["center-x"]), Number(values["center-y"])],
          zoom: Number(values.zoom),
        }
      : undefined,
  });
  console.log(`Prepared ${snapshot.mapId}/${snapshot.snapshotId} in ${resolve(values.out)}`);
}
