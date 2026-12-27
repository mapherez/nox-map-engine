import { it, expect, afterEach } from "vite-plus/test";
import { copyFile, mkdtemp, readFile, writeFile, rm, stat } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import sharp from "sharp";
import { importGis, run } from "./index.js";
import { StaticHttpDataSource } from "@nox-map/data-source-static";
import { isLineGeometry, measureLine } from "@nox-map/core";

const dirs: string[] = [];
async function temporary() {
  const root = await mkdtemp(join(tmpdir(), "nox-coast-"));
  dirs.push(root);
  return {
    input: join(root, "local.geojson"),
    config: join(root, "config.json"),
    out: join(root, "dist"),
  };
}
afterEach(async () => {
  for (const root of dirs.splice(0)) await rm(root, { recursive: true, force: true });
});
const input = resolve("tests/fixtures/quiet-coast.gpkg"),
  config = resolve("tests/fixtures/quiet-coast.json");

it("round-trips an actual GDAL GeoPackage through the static provider without publishing private columns", async () => {
  const { out } = await temporary();
  const before = await readFile(input);
  const snapshot = await importGis({ input, config, out });
  expect((await readFile(input)).equals(before)).toBe(true);
  expect(snapshot.bounds).toEqual([0, 0, 100, 80]);
  expect(snapshot.entities).toHaveLength(10);
  expect(snapshot.layers).toHaveLength(7);
  const provider = new StaticHttpDataSource({
    catalogUrl: "https://example.test/catalog.json",
    request: async (url) => new Response(await readFile(join(out, new URL(url).pathname), "utf8")),
  });
  const result = await provider.getSnapshot(
    { mapId: "quiet-coast" },
    { signal: new AbortController().signal },
  );
  expect(result.entities).toEqual(snapshot.entities);
  expect(result.sources[0]).toMatchObject({
    type: "image",
    unitsPerPixel: 0.05,
    asset: { uri: "https://example.test/background.webp" },
  });
  expect((await sharp(join(out, "background.webp")).metadata()).width).toBe(2000);
  expect(JSON.stringify(result)).not.toContain("Working copy only");
  expect(result.entities.find((e) => e.id === "places:watch")).toMatchObject({
    label: "The Watch",
    metadata: { kind: "Signal tower" },
    geometry: { type: "Point", coordinates: [expect.closeTo(17.7), expect.closeTo(23.4)] },
  });
  const route = result.entities.find((e) => e.id === "journeys:lantern")!;
  if (!isLineGeometry(route.geometry)) throw new Error("Missing route geometry");
  expect(measureLine(route.geometry, result.coordinateSystem).length).toBeCloseTo(73.107, 3);
  const bundled = resolve("apps/standalone/public/maps/quiet-coast");
  for (const file of ["map.json", "entities.json"]) {
    expect(JSON.parse(await readFile(join(out, file), "utf8"))).toEqual(
      JSON.parse(await readFile(join(bundled, file), "utf8")),
    );
  }
  await expect(importGis({ input, config, out })).rejects.toThrow("already exists");
});

it("ignores unrequested binary attachments and rejects mixed spatial references", async () => {
  const { out } = await temporary();
  const copy = join(dirname(out), "edited.gpkg");
  await copyFile(input, copy);
  const edit = (sql: string) => {
    const db = new DatabaseSync(copy);
    try {
      db.exec(sql);
    } finally {
      db.close();
    }
  };
  edit("ALTER TABLE places ADD COLUMN attachment BLOB DEFAULT X'FF01'");
  const map = await importGis({ input: copy, config, out });
  expect(map.entities.find((e) => e.id === "places:watch")?.metadata).toEqual({
    kind: "Signal tower",
  });
  edit("UPDATE gpkg_geometry_columns SET srs_id = 4326 WHERE table_name = 'places'");
  await expect(importGis({ input: copy, config, out: out + "-bad" })).rejects.toThrow(
    "different SRS",
  );
});

const layer = {
  id: "trails",
  title: "Trails",
  idField: "key",
  labelField: "title",
  descriptionField: "note",
  metadataFields: ["type"],
};
const settings = {
  mapId: "test",
  extent: [100, 100, 1100, 600],
  units: "km",
  scale: 0.1,
  layers: [layer],
};
const feature = {
  type: "Feature",
  geometry: {
    type: "LineString",
    coordinates: [
      [100, 100],
      [1100, 600],
    ],
  },
  properties: { key: 42, title: "River", note: "Public", type: "stream", private: "Hidden" },
};
async function setup(options: unknown, data = feature) {
  const files = await temporary();
  await writeFile(files.input, JSON.stringify({ type: "FeatureCollection", features: [data] }));
  await writeFile(files.config, JSON.stringify(options));
  return files;
}
it("runs the local JSON command, mapping stable IDs, units, origin and public fields", async () => {
  const files = await setup(settings);
  await run(["import-gis", files.input, "--config", files.config, "--out", files.out]);
  const entities = JSON.parse(await readFile(join(files.out, "entities.json"), "utf8"));
  expect(entities).toEqual([
    {
      id: "trails:42",
      layerId: "trails",
      geometry: {
        type: "LineString",
        coordinates: [
          [0, 50],
          [100, 0],
        ],
      },
      label: "River",
      description: "Public",
      metadata: { type: "stream" },
    },
  ]);
  expect(await readFile(join(files.out, "catalog.json"), "utf8")).not.toContain("thumbnail");
});
it("fails closed on missing layers, IDs, misaligned grids and invalid sizes", async () => {
  const files = await setup({ ...settings, layers: [{ ...layer, table: "absent" }] });
  await expect(importGis({ ...files, input })).rejects.toThrow("absent");
  for (const [options, error] of [
    [{ ...settings, extent: [2, 0, 1, 1] }, "extent"],
    [{ ...settings, extent: [0, 0, 1, 1] }, "outside"],
    [{ ...settings, layers: [{ ...layer, idField: "missing" }] }, "stable ID"],
    [{ ...settings, background: "base.png" }, "aspect ratio"],
  ] as const) {
    const next = await setup(options);
    if ("background" in options)
      await sharp({ create: { width: 10, height: 10, channels: 3, background: "#e1ddc2" } })
        .png()
        .toFile(join(dirname(next.config), options.background));
    await expect(importGis(next)).rejects.toThrow(error);
    await expect(stat(next.out)).rejects.toMatchObject({ code: "ENOENT" });
  }
  await expect(run(["import-gis", input])).rejects.toThrow("--config");
});
