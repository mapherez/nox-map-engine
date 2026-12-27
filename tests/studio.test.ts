import { it, expect } from "vite-plus/test";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  newWorld,
  readProject,
  writeProject,
  connections,
  putShape,
} from "../packages/engine/src/authoring/world";
import { terrain } from "../packages/engine/src/authoring/terrain";
import { inkPaths, elevationPixels } from "../packages/engine/src/authoring/cartography";

function sample() {
  const world = newWorld("Island", 1200, 800, 522);
  world.features.push(
    { id: "port", name: "Port", description: "A harbour", kind: "city", points: [[630, 240]] },
    {
      id: "valley",
      name: "",
      description: "",
      kind: "river",
      points: [
        [530, 210],
        [630, 240],
        [810, 360],
      ],
    },
  );
  return world;
}
it("round-trips control points through local metre coordinates, including closed coasts", () => {
  const world = sample(),
    project = writeProject(world);
  expect(project.features[1].geometry.coordinates).toEqual([630000, 560000]);
  expect(readProject(project)).toEqual(world);
  const drawn = inkPaths(world);
  expect(drawn.features[2].points.length).toBeGreaterThan(3);
  expect(drawn.features[2].points).toContainEqual([630, 240]);
  expect(world.features[2].points).toHaveLength(3);
});
it("rejects a foreign file, mismatched geometries, duplicate keys and invalid extents", () => {
  expect(() => readProject({ type: "FeatureCollection", features: [] })).toThrow("Atlas");
  const project = writeProject(sample());
  project.features[1].properties.atlas_id = "valley";
  expect(() => readProject(project)).toThrow();
  project.features[1].properties.atlas_id = "place";
  project.features[1].properties.kind = "mountains";
  expect(() => readProject(project)).toThrow("type");
  project.features[1].properties.kind = "city";
  project.atlas.width = 14;
  expect(() => readProject(project)).toThrow("dimensions");
  project.atlas.width = 600;
  expect(() => readProject(project)).toThrow("outside");
});
it("can move a shared vertex with a landmark without mutating undo history", () => {
  const world = sample();
  const city = world.features[1];
  const change = { ...city, points: [[720, 270] as [number, number]] };
  expect(connections(world, city)).toEqual([world.features[2]]);
  expect(putShape(world, change, true).features[2].points[1]).toEqual([720, 270]);
  expect(putShape(world, change, false).features[2].points[1]).toEqual([630, 240]);
  expect(world.features[1].points).toEqual([[630, 240]]);
});
it("makes deterministic relief with a shoreline, keeping terrain edits independent of names", () => {
  const world = sample();
  const a = terrain(world, 180);
  expect(a.metres[0]).toBeLessThan(0);
  expect(a.metres[60 * 180 + 90]).toBeGreaterThan(0);
  expect(elevationPixels(a)).toHaveLength(180 * 120 * 4);
  world.features[1].name = "New port";
  const repeat = terrain(world, 180);
  expect(Buffer.from(a.rgba).equals(Buffer.from(repeat.rgba))).toBe(true);
  world.features.shift();
  const ocean = terrain(world, 180);
  expect(ocean.metres.every((z) => z < 0)).toBe(true);
});
it("converts a Studio project through a GeoPackage without overwriting existing files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "atlas-gis-"));
  const file = join(dir, "test.atlas.json"),
    db = join(dir, "test.gpkg"),
    reimport = join(dir, "return.atlas.json");
  const convert = (input: string, output: string) =>
    execFileSync(resolve("node_modules/.bin/vpx"), ["scripts/studio-gis.ts", input, output], {
      stdio: "pipe",
    });
  try {
    const project = writeProject(sample());
    await writeFile(file, JSON.stringify(project));
    convert(file, db);
    expect(() => convert(file, db)).toThrow();
    convert(db, reimport);
    expect(JSON.parse(await readFile(reimport, "utf8"))).toEqual(project);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
