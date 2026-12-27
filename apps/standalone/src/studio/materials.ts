import { MemoryDataSource } from "@nox-map/browser";
import {
  symbol,
  TerrainWorker,
  type Relief,
  kinds,
  type Shape,
  type World,
  cartography,
  elevationPixels,
} from "@nox-map/authoring";
import { studio as en } from "../locales/studio";

export interface Materials {
  key: string;
  relief: Relief;
  assets: Map<string, Blob>;
}

async function buildTerrain(next: World, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new TerrainWorker();
  let abort: () => void;
  try {
    return await new Promise<Relief>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<Relief>) => resolve(data);
      worker.onerror = worker.onmessageerror = () => reject(new Error(en.terrainFailed));
      worker.postMessage(next);
    });
  } finally {
    signal.removeEventListener("abort", abort!);
    worker.terminate();
  }
}

export async function materials(next: World, signal: AbortSignal, cache?: Materials) {
  const key = JSON.stringify([
    next.seed,
    next.width,
    next.height,
    next.features
      .filter((f) => kinds[f.kind] === "Polygon" || f.kind === "pillar" || f.kind === "river")
      .map((f) => [f.kind, f.points]),
  ]);
  if (cache?.key === key) return cache;
  const relief = await buildTerrain(next, signal);
  const { width, height, rgba } = relief;
  const [physical, hypsometric] = await Promise.all([
    rasterBlob(width, height, rgba),
    rasterBlob(width, height, elevationPixels(relief)),
  ]);
  signal.throwIfAborted();
  return {
    key,
    relief,
    assets: new Map([
      ["physical", physical],
      ["elevation", hypsometric],
    ]),
  };
}

function rasterBlob(width: number, height: number, pixels: Uint8ClampedArray<ArrayBuffer>) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(new ImageData(pixels, width, height), 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Cannot encode terrain."))),
      "image/png",
    ),
  );
}

export function snapshot(
  world: World,
  relief: Relief,
  assets: Map<string, Blob>,
  compact: boolean,
  elevation: boolean,
) {
  for (const key of Object.keys(kinds)) {
    const drawing = symbol(key as Shape["kind"]);
    if (drawing) assets.set(key, new Blob([drawing], { type: "image/svg+xml" }));
  }
  return new MemoryDataSource([cartography(world, relief, compact, elevation)], assets);
}
