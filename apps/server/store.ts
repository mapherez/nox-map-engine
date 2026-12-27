import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readProject, writeProject } from "../../packages/engine/src/authoring/world";
import {
  maxProjectBytes,
  type AtlasWorld,
  type Catalog,
  type MapInfo,
  type Revision,
  type SavedMap,
} from "../studio-api";

export class StudioError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function databasePath(root: string) {
  return join(root, "database", "atlas.sqlite");
}

function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

export function schemaVersion(db: DatabaseSync) {
  return db.prepare("PRAGMA user_version").get()?.user_version;
}

function migrate(db: DatabaseSync) {
  transaction(db, () => {
    const version = schemaVersion(db);
    if (version === 1) return;
    if (version !== 0) throw new Error("Unsupported Studio database version.");
    db.exec(`
      CREATE TABLE worlds (
        id TEXT PRIMARY KEY, name TEXT NOT NULL
      ) STRICT;
      CREATE TABLE maps (
        id TEXT PRIMARY KEY,
        world_id TEXT NOT NULL REFERENCES worlds(id),
        revision INTEGER NOT NULL CHECK (revision > 0),
        FOREIGN KEY (id, revision) REFERENCES revisions(map_id, revision)
          DEFERRABLE INITIALLY DEFERRED
      ) STRICT;
      CREATE TABLE revisions (
        map_id TEXT NOT NULL REFERENCES maps(id),
        revision INTEGER NOT NULL CHECK (revision > 0),
        title TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        restored_from INTEGER,
        notes_visibility TEXT NOT NULL DEFAULT 'private' CHECK (notes_visibility = 'private'),
        project TEXT NOT NULL CHECK (json_valid(project)),
        PRIMARY KEY (map_id, revision),
        FOREIGN KEY (map_id, restored_from) REFERENCES revisions(map_id, revision)
      ) STRICT;
      PRAGMA user_version = 1;
    `);
  });
}

function encode(input: unknown) {
  let project: SavedMap["project"];
  try {
    project = writeProject(readProject(input));
  } catch {
    throw new StudioError(422, "Invalid Atlas v1 project.");
  }
  const json = JSON.stringify(project);
  if (Buffer.byteLength(json) > maxProjectBytes) throw new StudioError(413, "Project too large.");
  return { title: project.atlas.title, json };
}

function requireRevision(value: unknown): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
    throw new StudioError(400, "Invalid revision.");
}

const mapQuery = `SELECT m.id, m.world_id AS worldId, w.name AS worldName, r.title, r.revision,
  r.updated_at AS updatedAt FROM maps m JOIN worlds w ON w.id = m.world_id JOIN revisions r
  ON r.map_id = m.id AND r.revision = m.revision`;

export function openStudio(root: string) {
  for (const dir of ["database", "assets", "imports", "backups"])
    mkdirSync(join(root, dir), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(databasePath(root));
  try {
    db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    migrate(db);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;");
  } catch (e) {
    db.close();
    throw e;
  }

  function addWorld(name: unknown): AtlasWorld {
    if (typeof name !== "string" || !name.trim() || name.length > 100)
      throw new StudioError(422, "Choose a world name of up to 100 characters.");
    const world = { id: randomUUID(), name: name.trim() };
    db.prepare("INSERT INTO worlds (id, name) VALUES (?, ?)").run(world.id, world.name);
    return world;
  }

  function info(id: string) {
    const row = db.prepare(mapQuery + " WHERE m.id = ?").get(id);
    if (!row) throw new StudioError(404, "Map not found.");
    return row as unknown as MapInfo;
  }

  function readVersion(id: string, revision: number) {
    const row = db
      .prepare("SELECT title, project AS json FROM revisions WHERE map_id = ? AND revision = ?")
      .get(id, revision);
    if (!row) throw new StudioError(404, "Revision not found.");
    return { title: String(row.title), json: String(row.json) };
  }

  function load(id: string): SavedMap {
    const map = info(id);
    return { ...map, project: JSON.parse(readVersion(id, map.revision).json) };
  }

  function append(
    id: string,
    revision: number,
    data: ReturnType<typeof encode>,
    restoredFrom: number | null = null,
  ) {
    db.prepare(`INSERT INTO revisions (map_id, revision, title, updated_at, project, restored_from)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      id,
      revision,
      data.title,
      Date.now(),
      data.json,
      restoredFrom,
    );
    if (revision > 1) db.prepare("UPDATE maps SET revision = ? WHERE id = ?").run(revision, id);
    return info(id);
  }

  function nextRevision(id: string, base: unknown) {
    requireRevision(base);
    if (info(id).revision !== base) throw new StudioError(409, "Map has a newer revision.");
    return base + 1;
  }

  return {
    close: () => db.close(),
    ready: () => schemaVersion(db) === 1,
    // Serialize catalog changes across Studio processes and compare the draft again at activation.
    withRevision<T>(id: string, base: unknown, run: () => T) {
      return transaction(db, () => {
        nextRevision(id, base);
        return run();
      });
    },
    catalog(): Catalog {
      return {
        worlds: db.prepare("SELECT * FROM worlds ORDER BY rowid").all() as unknown as AtlasWorld[],
        maps: db
          .prepare(mapQuery + " ORDER BY r.updated_at DESC, r.rowid DESC")
          .all() as unknown as MapInfo[],
      };
    },
    addWorld,
    load,
    create(input: unknown, worldId?: unknown) {
      const data = encode(input);
      return transaction(db, () => {
        const parent = worldId === undefined ? addWorld(data.title).id : worldId;
        if (
          typeof parent !== "string" ||
          !db.prepare("SELECT id FROM worlds WHERE id = ?").get(parent)
        )
          throw new StudioError(404, "World not found.");
        const id = randomUUID();
        db.prepare("INSERT INTO maps (id, world_id, revision) VALUES (?, ?, 1)").run(id, parent);
        return append(id, 1, data);
      });
    },
    save(id: string, base: unknown, input: unknown) {
      const data = encode(input);
      return transaction(db, () => append(id, nextRevision(id, base), data));
    },
    history(id: string) {
      info(id);
      return db
        .prepare(`SELECT revision, title, updated_at AS updatedAt, restored_from AS restoredFrom
        FROM revisions WHERE map_id = ? ORDER BY revision DESC`)
        .all(id) as unknown as Revision[];
    },
    restore(id: string, base: unknown, target: unknown) {
      requireRevision(target);
      return transaction(db, () => {
        const next = nextRevision(id, base);
        if (target >= next - 1) throw new StudioError(400, "Choose an earlier revision.");
        const data = readVersion(id, target);
        const map = append(id, next, data, target);
        return { ...map, project: JSON.parse(data.json) } as SavedMap;
      });
    },
  };
}

export type StudioStore = ReturnType<typeof openStudio>;
