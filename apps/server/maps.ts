import { readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join } from "node:path";
import type { CatalogEntry, StaticCatalog } from "@nox-map/data-source-static";

export const snapshotPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const editionFile =
  /^(?:(?:map|entities)\.json|(?:physical|elevation|thumbnail)\.webp|(?:tree|pillar|cave|city|place)\.svg)$/;

export function entry(mapId: string, snapshotId: string, title: string): CatalogEntry {
  if (
    !/^map-[0-9a-f]{32}$/.test(mapId) ||
    !snapshotPattern.test(snapshotId) ||
    typeof title !== "string" ||
    !title.trim()
  )
    throw new Error("Invalid published map.");
  return {
    mapId,
    title,
    currentSnapshotId: snapshotId,
    thumbnail: { uri: "./" + snapshotId + "/thumbnail.webp" },
    snapshots: { [snapshotId]: "./" + snapshotId + "/map.json" },
  };
}

export function readCatalog(root: string): StaticCatalog {
  let content;
  try {
    content = readFileSync(join(root, "maps/catalog.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { maps: [] };
    throw error;
  }
  const catalog: StaticCatalog = JSON.parse(content);
  return {
    maps: catalog.maps.map((item) => entry(item.mapId, item.currentSnapshotId, item.title)),
  };
}

export interface MapFiles {
  catalog: StaticCatalog;
  read: (snapshot: string, filename: string) => Uint8Array | undefined;
}

// Use a fresh catalog for every request, even for an individual tile or icon.
export function publishedMaps(root: string): MapFiles {
  return {
    catalog: readCatalog(root),
    read: (snapshot, filename) => {
      try {
        return readFileSync(join(root, "maps", snapshot, filename));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      }
    },
  };
}

const contentTypes: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

// Both published maps and private previews resolve files against their own catalog.
// Never pass a request path to the filesystem or fall back to another data source.
export function serveMapData(res: ServerResponse, path: string, data: MapFiles) {
  const parts = path.split("/");
  let body: string | Uint8Array | undefined;
  if (path === "/maps/catalog.json") {
    body = JSON.stringify(data.catalog);
  } else if (
    parts.length === 4 &&
    parts[0] === "" &&
    parts[1] === "maps" &&
    snapshotPattern.test(parts[2]) &&
    editionFile.test(parts[3]) &&
    data.catalog.maps.some((m) => m.currentSnapshotId === parts[2])
  ) {
    body = data.read(parts[2], parts[3]);
  }
  if (body === undefined) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "Content-Type": contentTypes[extname(path)] });
  res.end(body);
}
