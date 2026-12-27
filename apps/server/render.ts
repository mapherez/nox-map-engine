import { Worker, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { validateSnapshot } from "@nox-map/core";
import { cartography, elevationPixels } from "../../packages/engine/src/authoring/cartography";
import { terrain } from "../../packages/engine/src/authoring/terrain";
import { symbol } from "../../packages/engine/src/authoring/symbols";
import type { Kind, World } from "../../packages/engine/src/authoring/world";
import { editionFile } from "./maps";

const readerLayers: Record<string, string> = {
  physical: "Terrain",
  elevation: "Elevation",
  paths: "Rivers & roads",
  regions: "Regions",
  places: "Places",
};

export type Files = Map<string, Uint8Array>;
export interface ApprovedMap {
  world: World;
  mapId: string;
  snapshotId: string;
  elevation: boolean;
}

// This worker only receives the filtered map. It cannot inherit the draft raster,
// private notes, external URLs, uploaded assets or hidden terrain modifiers.
export async function renderEdition(approved: ApprovedMap, longest = 2400): Promise<Files> {
  const { world, mapId, snapshotId, elevation } = approved;
  const relief = terrain(world, longest);
  const raw = { width: relief.width, height: relief.height, channels: 4 as const };
  const raster = sharp(relief.rgba, { raw });
  const files: Files = new Map();
  files.set("physical.webp", await raster.clone().webp({ quality: 90 }).toBuffer());
  files.set(
    "thumbnail.webp",
    await raster
      .clone()
      .resize({ width: 400, height: 300, fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer(),
  );
  if (elevation)
    files.set(
      "elevation.webp",
      await sharp(elevationPixels(relief), { raw }).webp({ quality: 92 }).toBuffer(),
    );

  const map = cartography(world, relief, false, false);
  map.mapId = mapId;
  map.snapshotId = snapshotId;
  map.sources = map.sources.filter((s) => s.id === "physical" || elevation);
  for (const source of map.sources) {
    if (source.type !== "image") throw new Error("Unsupported edition source.");
    source.asset.uri = "./" + source.id + ".webp";
  }
  const visible = new Set([...map.entities.map((e) => e.layerId), ...map.sources.map((s) => s.id)]);
  map.layers = map.layers.filter((layer) => visible.has(layer.id));
  for (const layer of map.layers) layer.title = readerLayers[layer.id] ?? layer.title;
  for (const entity of map.entities) {
    // Let paths stay visible at overview scale without crowding the place names.
    // The renderer still shows the label on hover or selection at any zoom.
    if (entity.layerId === "paths" && entity.style)
      entity.style.labelMinZoom = Math.log2(2000 / world.width);
    const icon = entity.style?.icon;
    if (icon) {
      const drawing = symbol(icon.uri as Kind);
      if (!drawing) throw new Error("Missing built-in icon.");
      const name = icon.uri + ".svg";
      files.set(name, Buffer.from(drawing));
      icon.uri = "./" + name;
    }
  }
  const { entities, ...manifest } = validateSnapshot(JSON.parse(JSON.stringify(map)));
  files.set("entities.json", Buffer.from(JSON.stringify(entities)));
  files.set(
    "map.json",
    Buffer.from(JSON.stringify({ ...manifest, entitiesUrl: "./entities.json" })),
  );
  validateFiles(approved, files);
  return files;
}

export function validateFiles(
  edition: { mapId: string; snapshotId: string; world: { title: string } },
  files: Files,
) {
  const json = (name: string) => JSON.parse(Buffer.from(files.get(name)!).toString("utf8"));
  const manifest = json("map.json");
  const map = validateSnapshot({ ...manifest, entities: json("entities.json") });
  if (
    manifest.entitiesUrl !== "./entities.json" ||
    map.mapId !== edition.mapId ||
    map.snapshotId !== edition.snapshotId ||
    map.title !== edition.world.title
  )
    throw new Error("Edition identity mismatch.");
  const required = new Set(["thumbnail.webp", "entities.json", "map.json"]);
  function asset(uri: string) {
    if (!uri.startsWith("./")) throw new Error("External edition asset.");
    required.add(uri.slice(2));
  }
  for (const source of map.sources) {
    if (source.type !== "image") throw new Error("Unsupported edition source.");
    asset(source.asset.uri);
  }
  for (const entity of map.entities) if (entity.style?.icon) asset(entity.style.icon.uri);
  if (
    files.size !== required.size ||
    [...required].some((name) => !editionFile.test(name) || !files.get(name)?.byteLength)
  )
    throw new Error("Incomplete edition.");
}

// Use the built server's worker entry so the private API stays responsive during terrain generation.
export function renderOffThread(data: ApprovedMap) {
  return new Promise<Files>((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: data });
    const timer = setTimeout(() => {
      reject(new Error("Edition rendering timed out."));
      void worker.terminate();
    }, 60000);
    worker.once("error", reject);
    worker.once("message", resolve);
    worker.once("exit", () => {
      clearTimeout(timer);
      reject(new Error("Renderer closed before producing an edition."));
    });
  });
}

export async function runRenderer() {
  const files = await renderEdition(workerData);
  parentPort!.postMessage(files);
}
