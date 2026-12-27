import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newWorld, writeProject } from "../packages/engine/src/authoring/world";
import type { Selection } from "../apps/studio-api";
import { projectEdition } from "../apps/server/projection";
import { renderEdition, validateFiles, type ApprovedMap } from "../apps/server/render";
import { openStudio, type StudioStore } from "../apps/server/store";
import { publisher } from "../apps/server/publisher";
import { readCatalog } from "../apps/server/maps";
import { backupStudio, restoreStudio } from "../apps/server/backup";

let root: string;
let volume: string;
let db: StudioStore;
const small = (input: ApprovedMap) => renderEdition(input, 160);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "atlas-publication-"));
  volume = join(root, "published");
  db = openStudio(root);
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});

function draft() {
  const world = newWorld("Confidential world", 1500, 1000, 7);
  world.features.push(
    {
      id: "port-secret",
      kind: "city",
      name: "Redacted",
      description: "Hidden betrayal",
      points: [[325, 310]],
    },
    {
      id: "private",
      kind: "pillar",
      name: "Hidden pillar",
      description: "Foreshadowing",
      points: [[710, 480]],
    },
    {
      id: "secret-river",
      kind: "river",
      name: "Secret river",
      description: "",
      points: [
        [500, 250],
        [510, 600],
        [910, 780],
      ],
    },
  );
  return world;
}
const selection: Selection = {
  title: "Open water",
  elevation: true,
  features: [
    { id: "mainland", kind: "land", label: "", description: "" },
    { id: "port-secret", kind: "city", label: "Port", description: "A harbour" },
  ],
};
const input = { base: 1, previous: null, selection };

it("removes secrets before terrain, thumbnail, search and symbol generation", async () => {
  const world = draft();
  const map = db.create(writeProject(world));
  const { approved } = projectEdition(db.load(map.id), selection);
  expect(JSON.stringify(approved)).not.toMatch(
    /Hidden|secret|Confidential|Redacted|private|Foreshadowing/,
  );
  const a = await small(approved);
  world.features.splice(2);
  world.features[1].description = "Entirely different secret";
  const clean = projectEdition({ ...map, project: writeProject(world) }, selection).approved;
  const b = await small({ ...clean, snapshotId: approved.snapshotId });
  for (const [key, value] of a)
    expect(Buffer.from(value).equals(Buffer.from(b.get(key)!)), key).toBe(true);
  expect([...a.keys()].sort()).toEqual([
    "city.svg",
    "elevation.webp",
    "entities.json",
    "map.json",
    "physical.webp",
    "thumbnail.webp",
  ]);
  const withPillar = projectEdition(db.load(map.id), {
    ...selection,
    features: selection.features.concat({
      id: "private",
      kind: "pillar",
      label: "Public tower",
      description: "",
    }),
  });
  const c = await small(withPillar.approved);
  expect(Buffer.from(c.get("physical.webp")!).equals(Buffer.from(a.get("physical.webp")!))).toBe(
    false,
  );
  a.delete("city.svg");
  expect(() => validateFiles(approved, a)).toThrow("Incomplete");
});

it("keeps rivers searchable while reserving their labels for closer views", async () => {
  const map = db.create(writeProject(draft()));
  const { approved } = projectEdition(db.load(map.id), {
    ...selection,
    features: [
      selection.features[0],
      { id: "secret-river", kind: "river", label: "Tidewater", description: "" },
    ],
  });
  const files = await small(approved);
  const [river] = JSON.parse(Buffer.from(files.get("entities.json")!).toString("utf8"));
  expect(river.label).toBe("Tidewater");
  expect(river.style.labelMinZoom).toBeGreaterThan(Math.log2(950 / approved.world.width));
  expect(river.style.labelMinZoom).toBeLessThan(Math.log2(2400 / approved.world.width));
  expect(river.geometry.coordinates.length).toBeGreaterThan(3);
});

it("rejects unknown fields, wrong kinds, empty or duplicate selections and hidden references", () => {
  const map = db.create(writeProject(draft()));
  const saved = db.load(map.id);
  for (const features of [
    [],
    [selection.features[0], selection.features[0]],
    [{ ...selection.features[1], id: "missing" }],
    [{ ...selection.features[1], kind: "river" }],
    [{ ...selection.features[1], label: "" }],
    [{ ...selection.features[1], icon: "secret.png" }],
    [{ ...selection.features[1], links: ["private"] }],
  ]) {
    expect(() => projectEdition(saved, { ...selection, features })).toThrow();
  }
  expect(() => projectEdition(saved, { ...selection, title: "  " })).toThrow();
  expect(() => projectEdition(saved, { ...selection, includeNotes: true })).toThrow();
  expect(readCatalog(volume).maps).toEqual([]);
});

it("pins both the reviewed draft and live edition, including changes while rendering", async () => {
  const map = db.create(writeProject(draft()));
  const service = publisher(db, root, volume, small);
  const first = await service.preview(map.id, input);
  const second = await service.preview(map.id, input);
  service.publish(map.id, { ticket: second.ticket });
  expect(() => service.publish(map.id, { ticket: first.ticket })).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  expect(() => service.publish(map.id, { ticket: second.ticket })).toThrow(
    expect.objectContaining({ status: 410 }),
  );
  const previous = second.edition.snapshotId;
  const next = await service.preview(map.id, { ...input, previous });
  db.save(map.id, 1, writeProject(draft()));
  expect(() => service.publish(map.id, { ticket: next.ticket })).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  const concurrent = publisher(db, root, volume, async (data) => {
    db.save(map.id, 2, writeProject(draft()));
    return small(data);
  });
  await expect(concurrent.preview(map.id, { ...input, base: 2, previous })).rejects.toMatchObject({
    status: 409,
  });
  expect(service.state(map.id).current).toBe(previous);
  expect(service.state(map.id).editions).toHaveLength(1);
});

it("leaves a complete edition active after a failed switch and rejects a damaged rollback", async () => {
  const map = db.create(writeProject(draft()));
  const service = publisher(db, root, volume, small);
  const first = await service.preview(map.id, input);
  service.publish(map.id, { ticket: first.ticket });
  const previous = first.edition.snapshotId;
  const next = await service.preview(map.id, {
    ...input,
    previous,
    selection: { ...selection, features: selection.features.slice(0, 1) },
  });
  expect(next.removed).toEqual(["Port"]);
  const blocked = join(volume, "maps", next.edition.snapshotId);
  writeFileSync(blocked, "Simulate an unavailable destination");
  expect(() => service.publish(map.id, { ticket: next.ticket })).toThrow();
  expect(service.state(map.id).editions).toEqual([first.edition]);
  expect(service.state(map.id).current).toBe(previous);
  expect(existsSync(join(volume, "maps", previous, "city.svg"))).toBe(true);
  rmSync(blocked);
  service.publish(map.id, { ticket: next.ticket });
  const item = readCatalog(volume).maps[0];
  expect(existsSync(join(volume, "maps", previous))).toBe(false);
  writeFileSync(
    join(root, "assets", "editions", item.mapId, previous, "files", "map.json"),
    "corrupt",
  );
  await expect(
    service.preview(map.id, { base: 1, previous: item.currentSnapshotId, restore: previous }),
  ).rejects.toThrow("verification");
  expect(service.state(map.id).current).toBe(next.edition.snapshotId);
});

it("keeps other maps online, isolates tickets and restores archives without automatically publishing", async () => {
  const a = db.create(writeProject(draft()));
  const b = db.create(writeProject(draft()), a.worldId);
  const service = publisher(db, root, volume, small);
  const first = await service.preview(a.id, input);
  const second = await service.preview(b.id, input);
  expect(() => service.publish(b.id, { ticket: first.ticket })).toThrow("Unknown review");
  service.publish(a.id, { ticket: first.ticket });
  service.publish(b.id, { ticket: second.ticket });
  expect(readCatalog(volume).maps).toHaveLength(2);
  service.withdraw(a.id, { base: 1, previous: first.edition.snapshotId });
  expect(readCatalog(volume).maps.map((m) => m.currentSnapshotId)).toEqual([
    second.edition.snapshotId,
  ]);
  const backup = join(root, "backups", "copy"),
    recovery = join(root, "recovery");
  backupStudio(root, backup);
  restoreStudio(backup, recovery);
  const restored = openStudio(recovery);
  try {
    const recovered = publisher(restored, recovery, join(recovery, "published"), small);
    expect(recovered.state(a.id).editions).toEqual([first.edition]);
    expect(recovered.state(b.id).current).toBeNull();
    const archived = await recovered.preview(a.id, {
      base: 1,
      previous: null,
      restore: first.edition.snapshotId,
    });
    expect(archived.edition).toEqual(first.edition);
  } finally {
    restored.close();
  }
});
