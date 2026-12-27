import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupStudio, restoreStudio } from "../apps/server/backup";
import { databasePath, openStudio, type StudioStore } from "../apps/server/store";
import {
  newWorld,
  putShape,
  readProject,
  writeProject,
} from "../packages/engine/src/authoring/world";

let root: string;
let store: StudioStore;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "atlas-store-"));
  store = openStudio(root);
});
afterEach(() => {
  store.close();
  rmSync(root, { force: true, recursive: true });
});

function island() {
  const map = newWorld("The Reach", 1200, 800, 17);
  map.features.push(
    {
      id: "spring",
      kind: "place",
      name: "Spring",
      description: "Author note",
      points: [[432, 216]],
    },
    {
      id: "grove",
      kind: "forest",
      name: "Wood",
      description: "",
      points: [
        [432, 216],
        [650, 200],
        [575, 450],
      ],
    },
  );
  return map;
}

it("reopens private v1 maps after restart with stable ids, geometry and ordered history", () => {
  const world = island();
  const project = writeProject(world);
  expect(project.features[1].geometry.coordinates).toEqual([432000, 584000]);
  const map = store.create(project);
  const marker = world.features[1];
  const moved = putShape(world, { ...marker, points: [[310, 417]] }, true);
  expect(store.save(map.id, 1, writeProject(moved)).revision).toBe(2);
  store.close();
  store = openStudio(root);
  expect(readProject(store.load(map.id).project)).toEqual(moved);
  expect(store.load(map.id).project.features[2].geometry.coordinates[0]).toContainEqual([
    310000, 383000,
  ]);
  expect(store.restore(map.id, 2, 1)).toEqual(expect.objectContaining({ revision: 3, project }));
  expect(store.history(map.id).map((r) => [r.revision, r.restoredFrom])).toEqual([
    [3, 1],
    [2, null],
    [1, null],
  ]);
  const db = new DatabaseSync(databasePath(root), { readOnly: true });
  try {
    expect(db.prepare("SELECT DISTINCT notes_visibility FROM revisions").all()).toEqual([
      { notes_visibility: "private" },
    ]);
  } finally {
    db.close();
  }
});

it("imports collisions as independent maps and rejects malformed data without partial worlds", () => {
  const project = writeProject(island());
  const a = store.create(project);
  const b = store.create(project, a.worldId);
  expect(a.id).not.toBe(b.id);
  const before = store.catalog();
  expect(before.worlds).toHaveLength(1);
  expect(before.maps).toHaveLength(2);
  expect(() => store.create(project, "missing")).toThrow("World");
  expect(() => store.create({ ...project, atlas: { ...project.atlas, version: 2 } })).toThrow("v1");
  expect(() =>
    store.create({ ...project, features: [...project.features, project.features[1]] }),
  ).toThrow("v1");
  expect(store.catalog()).toEqual(before);
  expect(store.load(a.id).project).toEqual(store.load(b.id).project);
});

it("rejects stale changes and restores from a second connection without advancing the head", () => {
  const project = writeProject(island());
  const map = store.create(project);
  const tab = openStudio(root);
  try {
    const saved = store.save(map.id, 1, writeProject({ ...island(), title: "A" }));
    expect(() => tab.save(map.id, 1, project)).toThrow(expect.objectContaining({ status: 409 }));
    expect(() => tab.restore(map.id, 1, 1)).toThrow(expect.objectContaining({ status: 409 }));
    expect(() => tab.save(map.id, "2", project)).toThrow("revision");
    expect(tab.catalog().maps).toEqual([saved]);
    expect(tab.history(map.id)).toHaveLength(2);
  } finally {
    tab.close();
  }
});

it("rolls back a failed write and refuses a future schema", () => {
  const map = store.create(writeProject(island()));
  const db = new DatabaseSync(databasePath(root));
  try {
    db.exec(
      "CREATE TRIGGER blocked BEFORE UPDATE ON maps BEGIN SELECT RAISE(ABORT,'disk error'); END;",
    );
    expect(() => store.save(map.id, 1, writeProject(island()))).toThrow("disk error");
    expect(store.history(map.id)).toHaveLength(1);
    expect(store.load(map.id).revision).toBe(1);
    db.exec("PRAGMA user_version=9");
    expect(() => openStudio(root)).toThrow("version");
    expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(9);
  } finally {
    db.close();
  }
});

it("backs up an open database and associated files and verifies recovery in an empty directory", () => {
  const project = writeProject(island());
  const map = store.create(project);
  const dir = join(root, "backups", "one");
  const recovery = join(root, "restored");
  mkdirSync(join(root, "assets", "places"));
  writeFileSync(join(root, "assets", "places", "map.png"), "original");
  writeFileSync(join(root, "imports", "old.json"), "import");
  backupStudio(root, dir);
  store.save(map.id, 1, writeProject({ ...island(), title: "Edited" }));
  writeFileSync(join(root, "assets", "places", "map.png"), "changed");
  restoreStudio(dir, recovery);
  const restored = openStudio(recovery);
  try {
    expect(restored.load(map.id)).toEqual({ ...map, project });
    expect(readFileSync(join(recovery, "assets", "places", "map.png"), "utf8")).toEqual("original");
    expect(readFileSync(join(recovery, "imports", "old.json"), "utf8")).toEqual("import");
    expect(() => restoreStudio(dir, recovery)).toThrow("empty");
    expect(() => backupStudio(root, dir)).toThrow("empty");
    writeFileSync(join(dir, "imports", "old.json"), "corrupt");
    expect(() => restoreStudio(dir, join(root, "bad"))).toThrow("integrity");
    expect(store.load(map.id).revision).toBe(2);
  } finally {
    restored.close();
  }
});

it("refuses symlinks and recursive backups", () => {
  expect(() => backupStudio(root, join(root, "assets", "loop"))).toThrow("backups");
  symlinkSync(root, join(root, "imports", "link"), "dir");
  expect(() => backupStudio(root, join(root, "backups", "bad"))).toThrow("ordinary");
});
